import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.concurrent.TimeUnit;

public class ProcessScope {
    private static int processValue = 1;

    public static void main(String[] args) throws Exception {
        if (args.length > 0 && "--child".equals(args[0])) {
            processValue = 0;
            System.out.println(processValue);
            return;
        }
        String javaBin = ProcessHandle.current().info().command().orElse("java");
        String cp = System.getProperty("java.class.path");
        Process p = new ProcessBuilder(javaBin, "-cp", cp, "ProcessScope", "--child").start();
        String line;
        try (BufferedReader br = new BufferedReader(new InputStreamReader(p.getInputStream()))) {
            line = br.readLine();
        }
        if (!p.waitFor(5, TimeUnit.SECONDS)) {
            p.destroyForcibly();
            throw new RuntimeException("child process did not exit");
        }
        if (p.exitValue() != 0) throw new RuntimeException("child exited with status " + p.exitValue());
        int childValue = Integer.parseInt(line.trim());
        if (processValue != 1 || childValue != 0) throw new AssertionError("unexpected process-state result");
        System.out.printf("parent private value=%d; child reported value=%d via pipe%n", processValue, childValue);
    }
}
