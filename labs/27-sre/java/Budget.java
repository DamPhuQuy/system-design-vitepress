import java.util.Objects;

public class Budget {
    record Decision(String status, Integer low, Integer high) {}

    static Decision decision(int total, int bad, int unknown, int forecast, int reserve, boolean blocked) {
        if (total < 0 || bad < 0 || unknown < 0 || forecast < 0 || reserve < 0 || bad + unknown > total) {
            throw new IllegalArgumentException("invalid counts");
        }
        if (total == 0) return new Decision(blocked ? "contain" : "no evidence", null, null);
        int limit = total / 1000;
        int low = limit - bad - unknown;
        int high = limit - bad;
        if (blocked) return new Decision("contain", low, high);
        if (high <= 0 || high < forecast + reserve) return new Decision("hold", low, high);
        if (low <= 0 || low < forecast + reserve) return new Decision("resolve unknowns", low, high);
        return new Decision("review limited rollout", low, high);
    }

    static void check(boolean ok, String msg) {
        if (!ok) throw new AssertionError(msg);
    }

    public static void main(String[] args) {
        int n = 2_400_000;
        check(Objects.equals(decision(n, 2140, 180, 60, 40, false), new Decision("resolve unknowns", 80, 260)), "c1");
        check(Objects.equals(decision(n, 2140, 30, 60, 40, false), new Decision("review limited rollout", 230, 260)), "c2");
        check(Objects.equals(decision(n, 2401, 0, 0, 0, false), new Decision("hold", -1, -1)), "c3");
        check("contain".equals(decision(n, 0, 0, 0, 0, true).status()), "c4");
        check("hold".equals(decision(999, 0, 0, 0, 0, false).status()), "c5");
        check("no evidence".equals(decision(0, 0, 0, 0, 0, false).status()), "c6");
        check("contain".equals(decision(0, 0, 0, 0, 0, true).status()), "c7");
        System.out.println("Seven policy checks passed.");
    }
}
