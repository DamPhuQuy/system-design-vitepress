import labcommon.Json;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

public class Rehearse {
    static final double THRESHOLD = 14.4;

    record LedgerRow(int minute, String site, String revision, int due, int bad, int cumulativeDue, int cumulativeBad) {}
    record VisibleRow(int minute, String site, String revision, int checkpointAgeS, int cumulativeDue,
                      int cumulativeBad, int unverifiedSlots, Double exact5mBurn, Double exact1hBurn,
                      boolean evidenceMissing, String decision) {}
    record ChangeRow(int minute, String site, String decision) {}
    record ReplayOut(List<LedgerRow> ledger, List<VisibleRow> visible, List<ChangeRow> changes) {}

    static Double burn(List<Integer> counts, int window) {
        if (counts.size() < window) return null;
        int sum = 0;
        for (int i = counts.size() - window; i < counts.size(); i++) {
            Integer v = counts.get(i);
            if (v == null) return null;
            sum += v;
        }
        return sum / (1000.0 * window) / 0.001;
    }

    static ReplayOut replay(String action) {
        if (!"rollback".equals(action) && !"wait".equals(action)) throw new IllegalArgumentException(action);
        List<LedgerRow> ledger = new ArrayList<>();
        List<VisibleRow> visible = new ArrayList<>();
        List<ChangeRow> changes = new ArrayList<>();
        for (String site : List.of("A", "B")) {
            List<Integer> history = new ArrayList<>();
            int totalBad = 0, verified = 0, checkpoint = 0, streak = 0;
            String previous = "observe";
            boolean withdrawn = false;
            for (int t = 1; t <= 75; t++) {
                boolean candidate = "B".equals(site) && t >= 61 && !withdrawn;
                String rev = candidate ? "r2" : "r1";
                int bad = candidate ? 200 : 0;
                totalBad += bad;
                ledger.add(new LedgerRow(t, site, rev, 1000, bad, 1000 * t, totalBad));
                boolean reporting = !("B".equals(site) && t >= 66 && t <= 68);
                if (reporting) {
                    history.clear();
                    for (LedgerRow r : ledger) if (site.equals(r.site())) history.add(r.bad());
                    checkpoint = t;
                    verified = totalBad;
                } else {
                    history.add(null);
                }
                int age = (t - checkpoint) * 60;
                int unknown = (t - checkpoint) * 1000;
                Double sb = burn(history, 5), lb = burn(history, 60);
                boolean fast = sb != null && lb != null && Math.min(sb, lb) > THRESHOLD;
                streak = (reporting && bad == 0 && !candidate) ? streak + 1 : 0;
                String dec = "observe";
                if ("B".equals(site) && t >= 61) {
                    if (unknown > 0) dec = "hold, verify independently";
                    else if (fast && !withdrawn && "rollback".equals(action)) {
                        dec = "withdraw r2 after this minute";
                        withdrawn = true;
                    } else if (fast && !withdrawn) dec = "page, no intervention in control";
                    else if (!withdrawn) dec = "investigate canary";
                    else if (streak >= 5) dec = "service recovered, hold release";
                    else dec = "verify recovery";
                }
                visible.add(new VisibleRow(t, site, rev, age, 1000 * checkpoint, verified, unknown, sb, lb, age > 90, dec));
                if (!dec.equals(previous)) changes.add(new ChangeRow(t, site, dec));
                previous = dec;
            }
        }
        ledger.sort(Comparator.comparingInt(LedgerRow::minute).thenComparing(LedgerRow::site));
        visible.sort(Comparator.comparingInt(VisibleRow::minute).thenComparing(VisibleRow::site));
        changes.sort(Comparator.comparingInt(ChangeRow::minute).thenComparing(ChangeRow::site));
        return new ReplayOut(ledger, visible, changes);
    }

    static Map<String, Object> summary(List<LedgerRow> ledger) {
        LedgerRow last = ledger.stream().filter(r -> "B".equals(r.site())).reduce((a, b) -> b).orElseThrow();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("site", "B");
        m.put("eligible", last.cumulativeDue());
        m.put("bad", last.cumulativeBad());
        m.put("good", last.cumulativeDue() - last.cumulativeBad());
        m.put("last_revision", last.revision());
        return m;
    }

    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    static void runTests() {
        var out = replay("rollback");
        Map<Integer, VisibleRow> b = new LinkedHashMap<>();
        List<VisibleRow> a = new ArrayList<>();
        for (var r : out.visible()) {
            if ("B".equals(r.site())) b.put(r.minute(), r);
            else a.add(r);
        }
        check(b.get(64).exact1hBurn() < THRESHOLD, "b64");
        check(Math.abs(b.get(65).exact1hBurn() - 1000.0 / 60.0) < 1e-7, "b65 1h");
        check(b.get(65).exact5mBurn() == 200.0, "b65 5m");
        check("r2".equals(b.get(65).revision()) && "r1".equals(b.get(66).revision()), "rev");

        check(!b.get(66).evidenceMissing() && b.get(67).evidenceMissing(), "missing");
        check(b.get(68).exact5mBurn() == null && b.get(68).unverifiedSlots() == 3000, "b68");
        check(b.get(69).unverifiedSlots() == 0 && b.get(69).cumulativeBad() == 1000, "b69");

        check("verify recovery".equals(b.get(72).decision()), "b72");
        check("service recovered, hold release".equals(b.get(73).decision()), "b73");
        check(b.get(73).exact1hBurn() > THRESHOLD && b.get(73).exact5mBurn() == 0.0, "b73 burn");

        check((int) summary(out.ledger()).get("bad") == 1000, "rollback bad");
        check((int) summary(replay("wait").ledger()).get("bad") == 3000, "wait bad");
        for (var r : a) check(r.cumulativeBad() == 0 && r.unverifiedSlots() == 0, "site A");
        for (String site : List.of("A", "B")) {
            var rows = out.ledger().stream().filter(r -> site.equals(r.site())).toList();
            int sd = rows.stream().mapToInt(LedgerRow::due).sum();
            int sb = rows.stream().mapToInt(LedgerRow::bad).sum();
            var last = rows.get(rows.size() - 1);
            check(sd == last.cumulativeDue() && sb == last.cumulativeBad(), "accounting");
        }
        System.out.println("Ran 5 Java SRE rehearsal checks: OK");
    }

    static String csvCell(String s) {
        if (s.contains(",") || s.contains("\"") || s.contains("\n")) {
            return "\"" + s.replace("\"", "\"\"") + "\"";
        }
        return s;
    }

    public static void main(String[] args) throws Exception {
        if (Arrays.asList(args).contains("--test")) {
            runTests();
            return;
        }
        Path out = null;
        String action = "rollback";
        for (int i = 0; i < args.length; i++) {
            if ("--out".equals(args[i])) out = Path.of(args[++i]);
            else if ("--action".equals(args[i])) action = args[++i];
        }
        if (out == null) throw new IllegalArgumentException("pass --test or --out <dir>");
        var rep = replay(action);
        Files.createDirectories(out);
        List<String> obsLines = new ArrayList<>();
        obsLines.add("minute,site,revision,checkpoint_age_s,cumulative_due,cumulative_bad,unverified_slots,exact_5m_burn,exact_1h_burn,evidence_missing,decision");
        for (var r : rep.visible()) {
            obsLines.add(String.join(",", String.valueOf(r.minute()), r.site(), r.revision(),
                String.valueOf(r.checkpointAgeS()), String.valueOf(r.cumulativeDue()), String.valueOf(r.cumulativeBad()),
                String.valueOf(r.unverifiedSlots()),
                r.exact5mBurn() == null ? "" : String.valueOf(r.exact5mBurn()),
                r.exact1hBurn() == null ? "" : String.valueOf(r.exact1hBurn()),
                String.valueOf(r.evidenceMissing()), csvCell(r.decision())));
        }
        Files.write(out.resolve("observer.csv"), obsLines, StandardCharsets.UTF_8);
        List<String> ledLines = new ArrayList<>();
        ledLines.add("minute,site,revision,due,bad,cumulative_due,cumulative_bad");
        for (var r : rep.ledger()) {
            ledLines.add(String.join(",", String.valueOf(r.minute()), r.site(), r.revision(),
                String.valueOf(r.due()), String.valueOf(r.bad()), String.valueOf(r.cumulativeDue()), String.valueOf(r.cumulativeBad())));
        }
        Files.write(out.resolve("audit-after-replay.csv"), ledLines, StandardCharsets.UTF_8);
        List<String> chLines = new ArrayList<>();
        chLines.add("minute,site,decision");
        for (var c : rep.changes()) chLines.add(c.minute() + "," + c.site() + "," + csvCell(c.decision()));
        Files.write(out.resolve("timeline.csv"), chLines, StandardCharsets.UTF_8);
        Files.writeString(out.resolve("review.json"), Json.stringify(summary(rep.ledger()), true, 2) + "\n");
        System.out.println("Read observer.csv first. Keep timeline.csv, audit-after-replay.csv and review.json closed until review.");
    }
}
