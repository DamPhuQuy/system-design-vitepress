import labcommon.SqliteDb;

import java.nio.file.Files;
import java.nio.file.Path;

public class CheckQuery {
    public static void main(String[] args) throws Exception {
        Path p = Path.of("27-sre", "duplicates.sql");
        if (!Files.exists(p)) p = Path.of("..", "duplicates.sql");
        String query = Files.readString(p);
        try (SqliteDb db = SqliteDb.open(":memory:")) {
            db.execScript("""
                CREATE TABLE booking(class_id INTEGER, seat_id INTEGER, status TEXT);
                INSERT INTO booking VALUES (1,2,'active'),(1,2,'cancelled'),(2,2,'active');
            """);
            if (!db.query(query).isEmpty()) throw new AssertionError("clean fixture failed");
            db.exec("INSERT INTO booking VALUES (1,2,'active')");
            var rows = db.query(query);
            if (rows.size() != 1 || (long) rows.get(0)[0] != 1L || (long) rows.get(0)[1] != 2L || (long) rows.get(0)[2] != 2L) {
                throw new AssertionError("conflict fixture failed");
            }
            System.out.println("Clean and conflicting fixtures passed.");
        }
    }
}
