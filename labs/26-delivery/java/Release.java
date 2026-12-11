import java.io.*;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;

public class Release {
    static void require(boolean ok, String msg) {
        if (!ok) {
            System.err.println(msg);
            System.exit(1);
        }
    }

    static String sha256Hex(byte[] b) throws Exception {
        byte[] h = MessageDigest.getInstance("SHA-256").digest(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : h) sb.append(String.format("%02x", x));
        return sb.toString();
    }

    static Path artifact(String digest) throws Exception {
        require(digest.matches("[0-9a-f]{64}"), "invalid digest");
        Path p = Path.of("store", digest + ".pyz");
        require(Files.isRegularFile(p), "artifact mismatch");
        require(sha256Hex(Files.readAllBytes(p)).equals(digest), "artifact mismatch");
        return p;
    }

    public static void main(String[] args) throws Exception {
        require(args.length >= 2, "use promote or probe");
        String op = args[0], env = args[1];
        require("staging".equals(env) || "live".equals(env), "unknown target");

        Path root = Path.of(env);
        Path pointer = root.resolve("current");
        try (FileChannel ch = FileChannel.open(root.resolve("lock"),
                StandardOpenOption.CREATE, StandardOpenOption.WRITE);
             FileLock ignored = ch.lock()) {
            String current = Files.exists(pointer) ? Files.readString(pointer).trim() : "empty";
            if ("promote".equals(op)) {
                require(args.length == 4, "promote requires expected candidate");
                String expected = args[2], candidate = args[3];
                require(current.equals(expected), "stale approval");
                artifact(candidate);
                Path tmp = Files.createTempFile(root, "cur-", ".tmp");
                Files.writeString(tmp, candidate + "\n", StandardCharsets.UTF_8);
                Files.move(tmp, pointer, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
                System.out.println(env + " " + current + " -> " + candidate);
            } else if ("probe".equals(op)) {
                Path pkg = artifact(current);
                Process p = new ProcessBuilder("python3", pkg.toString())
                    .redirectInput(root.resolve("sample").toFile())
                    .start();
                String res = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
                require(p.waitFor() == 0, "probe execution failed");
                System.out.println(env + " " + current + " observed " + res);
                require("100".equals(res), "wrong report");
            } else {
                require(false, "use promote or probe");
            }
        }
    }
}
