import java.math.BigInteger;

public class Checks {
    private static final class Fraction {
        final BigInteger num;
        final BigInteger den;

        Fraction(long n, long d) {
            this(BigInteger.valueOf(n), BigInteger.valueOf(d));
        }

        Fraction(BigInteger n, BigInteger d) {
            if (d.signum() == 0) throw new ArithmeticException("zero denominator");
            if (d.signum() < 0) {
                n = n.negate();
                d = d.negate();
            }
            BigInteger g = n.abs().gcd(d);
            this.num = n.divide(g);
            this.den = d.divide(g);
        }

        Fraction sub(Fraction o) {
            return new Fraction(num.multiply(o.den).subtract(o.num.multiply(den)), den.multiply(o.den));
        }

        Fraction mul(Fraction o) {
            return new Fraction(num.multiply(o.num), den.multiply(o.den));
        }

        Fraction div(Fraction o) {
            return new Fraction(num.multiply(o.den), den.multiply(o.num));
        }

        double toDouble() {
            return num.doubleValue() / den.doubleValue();
        }
    }

    private static boolean isClose(double a, double b) {
        if (a == b) return true;
        if (!Double.isFinite(a) || !Double.isFinite(b)) return false;
        return Math.abs(a - b) <= Math.max(1e-7 * Math.max(Math.abs(a), Math.abs(b)), 1e-9);
    }

    private static void check(int ch, double value, double expected, String unit) {
        if (!isClose(value, expected)) {
            throw new AssertionError("Mismatch ch=" + ch + ": got " + value + " expected " + expected);
        }
        System.out.printf("%2d  %12.5f  %s%n", ch, value, unit);
    }

    private static double drain(double backlog, double fresh, double capacity) {
        if (Math.min(backlog, Math.min(fresh, capacity)) < 0) {
            throw new IllegalArgumentException("negative workload");
        }
        if (backlog == 0) return 0.0;
        return capacity > fresh ? backlog / (capacity - fresh) : Double.POSITIVE_INFINITY;
    }

    private static long[] allowance(long total, Fraction target, long bad, long unresolved) {
        double t = target.toDouble();
        if (!(t >= 0.0 && t <= 1.0 && bad >= 0 && unresolved >= 0 && bad + unresolved <= total)) {
            throw new IllegalArgumentException("invalid population");
        }
        Fraction prod = new Fraction(1, 1).sub(target).mul(new Fraction(total, 1));
        long limit = prod.num.divide(prod.den).longValueExact();
        return new long[]{limit - bad - unresolved, limit - bad};
    }

    public static void main(String[] args) {
        check(0, (14 + 6) / 10.0, 2, "average CPU cores");
        check(1, 975 / 1000.0, .975, "lower possible success");
        check(1, (975 + 15) / 1000.0, .990, "upper possible success");
        check(2, 6 * .60 / .009, 400, "actions/s under CPU target");
        check(3, 80 - Math.log(.01) / .1, 126.05170186, "required service rate/s in M/M/1");
        check(4, 2 * 8.0 / 40, .4, "minimum transfer seconds");
        check(5, 24 + 2, 26, "hours of retry recognition");
        check(6, (5 - 1) * 90 - 320, 40, "spare useful requests/s");
        check(7, 1 - (600.0 / 30) / (12000.0 / 30), .95, "page visit reduction");
        check(8, drain(900, 25, 40), 60, "replica catch-up seconds");
        check(9, .18 * 5000 - 700, 200, "excess writes/s at hot owner");
        check(10, 1 - 300.0 / 2000, .85, "minimum hit fraction");
        check(11, (60 + 12000.0 / 300) / .8, 125, "attempts/s to meet deadline");
        check(12, 8 * 750 * 500 * 8 / 1e6, 24, "payload Mbit/s");
        check(13, 30 - 18, 12, "minutes of exposure");
        check(13, 60 + 5 - 30, 35, "minutes of interruption");
        check(14, .05 * .08 + .95 * .002, .0059, "aggregate error fraction");
        check(15, 1 - Math.pow(.98, 50), .6358303199, "chance of at least one trace");
        check(16, (1 + 9) / (10.0 + 990), .01, "fleet failure fraction");
        check(17, 9000 / (4 - 1.5), 3600, "seconds to reserve");
        double share = new Fraction(80, 1).div(new Fraction(1, 1).sub(new Fraction(999, 1000)).mul(new Fraction(1_000_000, 1))).toDouble();
        check(18, share, .08, "budget share consumed");
        check(19, Math.ceil(Math.log(.05) / Math.log1p(-.01)), 299, "independent trials under stated risk");
        check(20, 1 - 160.0 / 200, .20, "latency reduction");
        check(21, 9120.0 / (10000 - 400), .95, "success per start");
        check(21, 9120.0 / 10000, .912, "success per scheduled action");
        check(22, 1000.0 * 180 / 900000, .20, "first cost per thousand");
        check(22, 1000.0 * 160 / 640000, .25, "second cost per thousand");
        check(23, 180.0 / 3 - 15, 45, "minutes before planned drain");
        check(24, Math.ceil((500 + 240000.0 / 900) / .90), 852, "whole attempts/s required");
        check(25, (120 - 20) / 11, 9, "connections per Pod");
        check(26, 2.0 / 20, .1, "change fail rate");
        check(26, 4.0 / 20, .2, "deployment rework rate");
        check(27, 42 / (50 * 9.0 / 60 - 1.5), 7, "weeks to labor payback");
        check(28, 2000 * 1.5 / 60, 50, "staff hours/month before upkeep");
        check(29, 75.0 / (75 + 20 + 5), .75, "timely fraction");
        check(29, 7.0 / 10, .7, "workflow recall");

        if (!Double.isInfinite(drain(1, 2, 2)) || drain(0, 2, 2) != 0) throw new AssertionError("boundary cases");
        long[] iv = allowance(2_400_000, new Fraction(999, 1000), 2140, 180);
        if (iv[0] != 80 || iv[1] != 260) throw new AssertionError("budget interval");
        long[] ov = allowance(999, new Fraction(999, 1000), 1, 0);
        if (ov[0] != -1 || ov[1] != -1) throw new AssertionError("overspend must remain visible");
        if (!(1 - Math.pow(.99, 298) < .95 && .95 <= 1 - Math.pow(.99, 299))) throw new AssertionError("threshold check");
        System.out.println("All examples and boundary checks passed. Model assumptions still require evidence.");
    }
}
