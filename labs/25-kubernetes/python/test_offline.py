"""Offline checks for evidence classification and lifecycle guards. No cluster access."""
import sys
sys.dont_write_bytecode = True
import io
import json
import socket
import subprocess
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from textwrap import dedent
from unittest.mock import patch

import rehearse as r


def snap():
    deployment = {"metadata": {"generation": 2, "annotations": {"deployment.kubernetes.io/revision": "1"}},
                  "status": {"observedGeneration": 2, "readyReplicas": 2,
                             "availableReplicas": 2, "updatedReplicas": 2},
                  "spec": {"replicas": 2, "template": {"spec": {"containers": [
                      {"readinessProbe": {"httpGet": {"path": "/ready"}}}]}}}}
    pods = {"items": [{"metadata": {"name": n}, "spec": deployment["spec"]["template"]["spec"],
                       "status": {"phase": "Running", "conditions": [{"type": "Ready", "status": "True"}]}}
                      for n in ["a","b"]]}
    slices = {"items": [{"endpoints": [{"targetRef": {"name": n}, "conditions": {"ready": True}}]}
                        for n in ["a","b"]]}
    return r.state(deployment,pods,slices,{"spec":{"selector":{"app":"lab-api"}}})


class Offline(unittest.TestCase):
    def setUp(self):
        self.s = snap()
        self.checks = {"local":{"status":200},"route":{"status":200,"pod":"a"}}
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.d = r.Drill({}, self.temp.name, io.StringIO(), "unique")
        self.d.log = lambda *a, **kw: None

    def test_health_requires_all_slices_and_current_generation(self):
        for stage in ("baseline","undo","repaired"):
            self.assertTrue(r.matches(stage,self.s,self.checks))
        for bad in (dict(current=False),dict(destinations=["a"]),dict(updated=1),dict(ready=1)):
            self.assertFalse(r.matches("baseline",dict(self.s,**bad),self.checks))

    def test_bad_probe_needs_new_pod_404_and_old_service(self):
        self.s.update(updated=1,template="/missing")
        self.s["pods"]["c"] = dict(phase="Running",ready=False,probe="/missing")
        self.assertFalse(r.matches("broken-probe",self.s,self.checks))
        self.checks["new_probe"] = dict(status=404,pod="c")
        self.assertTrue(r.matches("broken-probe",self.s,self.checks))
        self.checks["route"] = dict(status=200,pod="c")
        self.assertFalse(r.matches("broken-probe",self.s,self.checks))

    def test_bad_route_requires_transport_loss_and_healthy_listener(self):
        self.s.update(selector="missing",destinations=[])
        for bad in ({},{"status":404},{"transport":"DNSFailure"},{"status":200,"pod":"a"}):
            self.checks["route"] = bad
            self.assertFalse(r.matches("broken-route",self.s,self.checks))
        self.checks["route"] = dict(transport="ConnectionRefusedError")
        self.assertTrue(r.matches("broken-route",self.s,self.checks))
        self.checks["local"] = dict(status=404)
        self.assertFalse(r.matches("broken-route",self.s,self.checks))

    def test_interrupted_observation_resets_streak(self):
        observations = [self.s, r.Failure("simulated transient exec failure"), self.s, self.s]
        with patch.object(self.d,"snapshot",side_effect=observations) as take, patch.object(
                self.d,"probe",return_value=dict(status=200,pod="a")), patch.object(r.time,"sleep"):
            self.d.wait("baseline")
            self.assertEqual(take.call_count,4)

    def test_collision_leaves_cluster_untouched(self):
        with patch.object(r,"run",return_value="unique") as call:
            with self.assertRaises(r.Failure):
                self.d.execute()
            self.assertEqual(call.call_count,1)

    def test_fault_triggers_scoped_cleanup(self):
        with patch.object(r,"run",return_value="") as call, patch.object(self.d,"events"), patch.object(
                self.d,"exercise",side_effect=r.Failure("injected")):
            with self.assertRaises(r.Failure):
                self.d.execute()
            args=[x.args[0] for x in call.call_args_list]
            self.assertEqual(args[-2],["kind","delete","cluster","--name","unique"])
            self.assertTrue(all(x.args[1]["KUBECONFIG"]==self.d.cfg for x in call.call_args_list))

    def test_remote_docker_refused(self):
        with patch.object(r.shutil,"which",return_value="/fake"), patch.dict(
                r.os.environ,{"DOCKER_HOST":"tcp://example.invalid"},clear=True):
            with self.assertRaises(r.Failure):
                r.local_env()

    def test_local_http_observer_and_manifest_handler(self):
        # Execute only the trusted local lab's embedded Python handler, binding loopback.
        source = r.MANIFEST.read_text().split("            - |\n",1)[1].split("\n          ports:",1)[0]
        definitions = dedent(source).split('\nThreadingHTTPServer((',1)[0]
        scope = {}
        exec(definitions,scope)
        def call(port,path):
            output=subprocess.check_output([sys.executable,"-c",r.CLIENT,"127.0.0.1",str(port),path],
                                           text=True,timeout=6)
            return json.loads(output)
        with ThreadingHTTPServer(("127.0.0.1",0),scope["API"]) as server:
            port=server.server_port
            thread=threading.Thread(target=server.serve_forever)
            thread.start()
            try:
                for path, status in [("/",200),("/ready",200),("/missing",404)]:
                    self.assertEqual(call(port,path),dict(status=status,pod=socket.gethostname()))
            finally:
                server.shutdown()
                thread.join()
        self.assertIn("transport",call(port,"/"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
