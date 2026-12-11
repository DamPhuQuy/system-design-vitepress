
<a id="sd-6"></a>

## 6. Load balancing, routing, and live deployments

Foundation review · [0.5](#sec-0-5) · [0.6](#sec-0-6) · [0.12](#sec-0-12) · [0.17](#sec-0-17)

[Contents](#contents) · [6.1](#sec-6-1) · [6.2](#sec-6-2) · [6.3](#sec-6-3) · [6.4](#sec-6-4) · [6.5](#sec-6-5) · [Formulas](#sd-25) · [Worked cases](#math-map)

Adding a process to a VPS can use an idle core if the first process uses only one. Both processes stop when the VPS fails. Set separate goals for capacity and for surviving the loss of a failure domain. A failure domain groups components that can fail together because they share a host, power supply, administrative account, faulty configuration, or another common dependency.
