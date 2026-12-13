# 单时钟采样流接口样例 · L1

FRAME_ACCEPT 是本例的接收事件。在时钟上升沿，rst_n、valid、ready 同为 1 时接收当前 data 一次。
当 rst_n 为 1 且 valid 为 1、ready 为 0 时，发送端须在后续采样沿保持 valid 和 data，直到发生接收或复位。复位有效的采样沿不计数。

| 上升沿 | 采样信号 | data | 预期累计接收数 |
| --- | --- | --- | --- |
| 1 | rst_n=0, valid=0, ready=1 | — | 0 |
| 2 | rst_n=1, valid=1, ready=0 | A | 0 |
| 3 | rst_n=1, valid=1, ready=1 | A | 1 |
| 4 | rst_n=1, valid=1, ready=1 | B | 2 |

FRAME_ACCEPT 预期接收序列为第 3 拍接收 A、第 4 拍接收 B，共 2 次。第 2 拍 ready=0，发送端保持 A 等待接收。
本表是原创仿真激励及期望值，实际 RTL 的结果需要由波形或计数断言核验。
