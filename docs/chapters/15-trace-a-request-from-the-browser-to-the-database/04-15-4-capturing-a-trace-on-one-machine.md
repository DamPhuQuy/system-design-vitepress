
<a id="sec-15-4"></a>

### 15.4. Capturing a trace on one machine

Use a test JVM, the official Java agent and a Collector build with `otlp`, `memory_limiter`, `batch` and `debug`. Pin versions. See [Collector configuration](https://opentelemetry.io/docs/collector/configuration/) and the [Java agent guide](https://opentelemetry.io/docs/zero-code/java/agent/getting-started/). This lab uses loopback in one network namespace. Across containers, use internal DNS and suitable private listener addresses. Keep ingestion ports private.

```yaml
receivers:
  otlp:
    protocols:
      http:
        endpoint: 127.0.0.1:4318
processors:
  memory_limiter:
    check_interval: 1s
    limit_mib: 256
    spike_limit_mib: 64
  batch:
    timeout: 1s
exporters:
  debug:
    verbosity: detailed
service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter, batch]
      exporters: [debug]
```

Save this as `otel.yaml`. Run `otelcol --config=otel.yaml` with the binary name for your distribution. A declared processor only runs once you include it in a pipeline. The memory limiter illustrates backpressure. RSS may exceed 256 MiB. Leave room for runtime overhead and measure peak usage. The debug exporter prints payloads, so use synthetic data.

```bash
OTEL_SERVICE_NAME=tude-api \
OTEL_TRACES_EXPORTER=otlp \
OTEL_METRICS_EXPORTER=none \
OTEL_LOGS_EXPORTER=none \
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf \
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 \
java -javaagent:./opentelemetry-javaagent.jar -jar app.jar
```

Call a route that queries the database and wait for the batch. Look for the resource and, with supported libraries, HTTP and JDBC spans sharing a trace ID. Stop the Collector and repeat. Watch export errors and application latency. Restart it and count losses. Bounded memory queues can drop data.

If spans are missing, check that the agent loaded, the request reached supported code, the sampler kept the trace, protocol and endpoint agree, the pipeline is active and the exporter reports no failures. Typical ports are 4317 for OTLP/gRPC and 4318 for OTLP/HTTP. HTTP base and trace-specific endpoints handle paths differently. Check `/v1/traces`. To use Tempo, replace debug with an OTLP exporter targeting its receiver. Point Grafana at Tempo's query API. Configure authentication, TLS and secret storage for your environment. Ingestion and query ports serve different purposes.
