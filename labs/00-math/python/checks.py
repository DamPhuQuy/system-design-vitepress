"""Recompute the 30 worked examples in Appendix A. Python 3.11+, no packages."""
from math import ceil, floor, isclose, log, log1p
from fractions import Fraction as F


def check(ch, value, expected, unit):
    if not isclose(value, expected, rel_tol=1e-7, abs_tol=1e-9):
        raise AssertionError((ch,value,expected))
    print(f"{ch:>2}  {float(value):12.5f}  {unit}")


def drain(backlog, fresh, capacity):
    if min(backlog, fresh, capacity) < 0:
        raise ValueError("negative workload")
    if backlog == 0:
        return 0
    return backlog/(capacity-fresh) if capacity > fresh else float("inf")


def allowance(total, target, bad, unresolved):
    if not (0 <= target <= 1 and min(bad,unresolved) >= 0 and bad+unresolved <= total):
        raise ValueError("invalid population")
    # Use a rational target to avoid flooring 0.999999... when one failure is allowed.
    limit = floor((1-target)*total)
    return limit-bad-unresolved, limit-bad


def main():
    check(0, (14+6)/10, 2, "average CPU cores")
    check(1, 975/1000, .975, "lower possible success")
    check(1, (975+15)/1000, .990, "upper possible success")
    check(2, 6*.60/.009, 400, "actions/s under CPU target")
    check(3, 80-log(.01)/.1, 126.05170186, "required service rate/s in M/M/1")
    check(4, 2*8/40, .4, "minimum transfer seconds")
    check(5, 24+2, 26, "hours of retry recognition")
    check(6, (5-1)*90-320, 40, "spare useful requests/s")
    check(7, 1-(600/30)/(12000/30), .95, "page visit reduction")
    check(8, drain(900,25,40), 60, "replica catch-up seconds")
    check(9, .18*5000-700, 200, "excess writes/s at hot owner")
    check(10, 1-300/2000, .85, "minimum hit fraction")
    check(11, (60+12000/300)/.8, 125, "attempts/s to meet deadline")
    check(12, 8*750*500*8/1e6, 24, "payload Mbit/s")
    check(13, 30-18, 12, "minutes of exposure")
    check(13, 60+5-30, 35, "minutes of interruption")
    check(14, .05*.08+.95*.002, .0059, "aggregate error fraction")
    check(15, 1-.98**50, .6358303199, "chance of at least one trace")
    check(16, (1+9)/(10+990), .01, "fleet failure fraction")
    check(17, 9000/(4-1.5), 3600, "seconds to reserve")
    check(18, F(80)/((1-F(999,1000))*1000000), .08, "budget share consumed")
    check(19, ceil(log(.05)/log1p(-.01)), 299, "independent trials under stated risk")
    check(20, 1-160/200, .20, "latency reduction")
    check(21, 9120/(10000-400), .95, "success per start")
    check(21, 9120/10000, .912, "success per scheduled action")
    check(22, 1000*180/900000, .20, "first cost per thousand")
    check(22, 1000*160/640000, .25, "second cost per thousand")
    check(23, 180/3-15, 45, "minutes before planned drain")
    check(24, ceil((500+240000/900)/.90), 852, "whole attempts/s required")
    check(25, (120-20)//11, 9, "connections per Pod")
    check(26, 2/20, .1, "change fail rate")
    check(26, 4/20, .2, "deployment rework rate")
    check(27, 42/(50*9/60-1.5), 7, "weeks to labor payback")
    check(28, 2000*1.5/60, 50, "staff hours/month before upkeep")
    check(29, 75/(75+20+5), .75, "timely fraction")
    check(29, 7/10, .7, "workflow recall")
    if drain(1,2,2)!=float("inf") or drain(0,2,2)!=0:
        raise AssertionError("boundary cases")
    if allowance(2400000,F(999,1000),2140,180)!=(80,260):
        raise AssertionError("budget interval")
    if allowance(999,F(999,1000),1,0)!=(-1,-1):
        raise AssertionError("overspend must remain visible")
    if not (1-.99**298 < .95 <= 1-.99**299):
        raise AssertionError("threshold check")
    print("All examples and boundary checks passed. Model assumptions still require evidence.")


if __name__=="__main__":
    main()
