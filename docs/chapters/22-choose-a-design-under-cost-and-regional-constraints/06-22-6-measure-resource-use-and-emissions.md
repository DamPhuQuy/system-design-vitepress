
<a id="sec-22-6"></a>

### 22.6. Measure resource use and emissions

If useful work doubles and electricity rises 50%, electricity per result falls 25% under the same measurement boundary. Total use still rises. Report both. Use an outcome such as 1,000 validated records so retries cannot improve the denominator.

The [Software Carbon Intensity specification](https://sci.greensoftware.foundation/) combines operational and allocated embodied emissions. For periods or regions $j$, let $E_j$ be electricity in kWh, $I_j$ its carbon intensity in gCO₂e/kWh, $M$ allocated hardware emissions in gCO₂e, and $R$ functional units.

$$
O=\sum_j E_jI_j,\qquad SCI=(O+M)/R.
$$

A batch uses 10 kWh at 300 gCO₂e/kWh, incurs 500 gCO₂e of allocated hardware emissions, and delivers 100,000 good results. At 1,000 results per unit, $R=100$ and SCI is 35 gCO₂e/unit. If $M$ is unknown, report the operational 30 separately. A reported SCI needs a declared system boundary and one consistent functional unit across included components. Include significant supporting infrastructure such as idle and failover capacity, monitoring, backups, and networking; disclose how shared hardware is allocated by time and resource share. If these inputs are unavailable, label the result operational-only or partial rather than a complete SCI score. Explain the electricity data source. A bill or CPU chart cannot establish emissions alone.

Remove repeated work, retire unused test environments, and set retention periods. Before moving a batch to cleaner hours, check freshness, deadlines, and transfer costs.
