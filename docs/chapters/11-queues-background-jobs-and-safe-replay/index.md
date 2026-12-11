
<a id="sd-11"></a>

## 11. Queues, background jobs and safe replay

Foundation review · [0.10](#sec-0-10) · [0.15](#sec-0-15) · [0.16](#sec-0-16)

[Contents](#contents) · [11.1](#sec-11-1) · [11.2](#sec-11-2) · [11.3](#sec-11-3) · [11.4](#sec-11-4) · [11.5](#sec-11-5) · [11.6](#sec-11-6) · [11.7](#sec-11-7) · [11.8](#sec-11-8) · [11.9](#sec-11-9) · [11.10](#sec-11-10) · [Formulas](#sd-25) · [Worked cases](#math-map)

A student uploads a video that takes five minutes to transcode. Under [RFC 9110 §15.3.3](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.3.3), HTTP 202 confirms acceptance for processing. The work can still fail. Saving the job durably before returning 202 is an application promise. The student wants to watch before class, so measure time from acceptance to playback, including the wait in the queue.

Synchronous work lets the caller learn the outcome immediately and often keeps related changes in one transaction. A queue can smooth short bursts or isolate failures in secondary tasks. It also introduces waiting, intermediate states and recovery work. An order API can decrement inventory and record an order together, then ask a worker to generate the PDF invoice. If it defers the inventory check too, the first response can only promise receipt. The UI must handle a later out-of-stock decision.

A *queue* holds pending work. A *broker* accepts, stores or routes messages. A *worker* runs the job. *Publish/subscribe* distributes a publication to multiple subscribers. An append-only *log* lets readers maintain independent positions within its retention window. One product can fill several roles. Label the durable owner, deletion rule and readers that need replay on your diagram.
