---
title: BFD
pubDate: 2026-12-25
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, MPLS, VRRP]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/bfd.md"
---

### 1. 产生背景与协议定位

网络故障不可避免，缩短故障检测时间是提高可用性的关键。物理层信号丢失可由接口快速感知，但在经二层交换机互联、跨传输设备或静态路由等场景中，设备无法依赖硬件信号判断对端可达性。传统做法依赖上层协议的 Hello 机制：OSPF、IS-IS、BGP 等路由协议的 Hello 检测通常为秒级，而静态路由本身根本没有故障检测机制。当链路速率达到 GB/s 量级时，秒级检测意味着海量数据包丢失。

BFD（Bidirectional Forwarding Detection，双向转发检测）提供了一个**通用的、标准化的、介质无关且协议无关的快速故障检测机制**。它在两个系统间建立会话并周期性发送轻量级检测报文，一旦规定时间内收不到对端报文即判定转发路径故障，再把结果通知上层应用模块。BFD 本身不负责选路或切换，只负责「快速发现」，真正的流量保护由被服务的 OSPF、静态路由、VRRP、BGP、MPLS 等模块完成。

---
### 2. 报文结构与字段语义

BFD 控制报文由强制部分与可选认证字段组成，可依据场景封装在 UDP（常见 UDP 4784）等不同承载中，协议版本目前为 1。

| 字段 | 含义 |
|---|---|
| Ver | 协议版本号，当前为 1 |
| Diag | 诊断字，标明本地 BFD 系统最近一次会话状态变化的原因 |
| Sta | 本地 BFD 状态（Down / Init / Up / AdminDown） |
| P（Poll） | 参数变化时置位，要求对端立即响应 |
| F（Final） | 对 P 置位报文的回应中必须置位 |
| C（Control Plane Independent） | 转发/控制分离标志，置位后控制平面变化不影响 BFD 检测 |
| A（Authentication Present） | 置 1 表示会话需要认证 |
| D（Demand） | 查询请求位，置位表示期望采用查询模式监测 |
| M | 预留位，为未来点对多点扩展而设 |
| Detect Mult | 检测超时倍数，用于计算检测超时时间 |
| Length | 报文长度，单位为字节 |
| My / Your Discriminator | 本地与远端会话标识符，用于区分不同 BFD 会话 |
| Desired Min TX / Required Min RX / Required Min Echo RX Interval | 期望最小发送间隔、要求最小接收间隔、回声接收间隔 |

---
### 3. 会话建立与状态机

#### 3.1 会话建立方式

BFD 通过控制报文中的本地标识符（Local Discriminator）与远端标识符（Remote Discriminator）区分会话，建立方式分为静态与动态：

- **静态建立**：手工配置本端 Local Discriminator 与 Remote Discriminator，且本端 Local 必须等于对端 Remote，配置完成后需 `commit` 生效；标识符一旦配置成功不可修改。
- **动态建立**：由应用（如 OSPF）触发，系统从动态标识符区间分配本地标识符，向对端发送 `Remote Discriminator = 0` 的控制报文；对端收到后判断该报文是否匹配本地会话，匹配则学习其 `Local Discriminator` 作为远端标识符，完成自协商。

#### 3.2 三次握手与三状态机

BFD 会话有 **Down、Init、Up** 三个状态（另有管理 Down，语义上属于 Down），建立与断开均需三次握手，使两端都能感知状态变化。状态迁移依据收到报文中的 Sta 字段综合判定：

| 当前状态 | 收到对端报文 | 迁移结果 |
|---|---|---|
| Down | Sta=Down | 保持 Down |
| Down | Sta=Init | 转 Init（部分实现中收到 Init 可直接转 Up） |
| Down | Sta=Up | 保持 Down，等待对端先脱离 Up |
| Init | Sta=Init 或 Up | 转 Up；否则检测超时回 Down |
| Up | Sta=Down 或检测超时 | 转 Down；管理 Down 亦立即转 Down |

---
### 4. 检测模式、检测时间与 Echo 功能

#### 4.1 异步模式与查询模式

两种模式的本质差异在于**检测位置**：

- **异步模式（Asynchronous）**：双方周期性互发 BFD 控制报文，检测位置在**对端**——本端在检测时间内未收到对端报文即宣布会话 Down；
- **查询模式（Demand）**：按需连续发送多个控制报文，检测位置在**本端**——本端检测自己发出的报文是否得到回应，超时则宣布 Down。

#### 4.2 检测时间计算

BFD 缺省发送间隔 1000 ms、接收间隔 1000 ms、本地检测倍数 3，等待恢复时间与延迟 Up 时间均为 0。实际收发间隔由双方协商取较大值：

- 本地实际发送间隔 = `MAX(本地 Desired Min TX, 对端 Required Min RX)`；
- 本地实际接收间隔 = `MAX(对端 Desired Min TX, 本地 Required Min RX)`；
- **异步模式**本地检测时间 = 本地实际接收间隔 × **对端** Detect Mult；
- **查询模式**本地检测时间 = 本地实际接收间隔 × **本端** Detect Mult。

由于同一条数据路径上只建立一个 BFD 会话，当多个上层应用共用时其参数要求可能不同，应配置一个能满足所有应用要求的统一参数；参数过小会增加 CPU 与报文开销，过大则失去快速检测意义。

#### 4.3 BFD Echo（单臂回声）

当两台直连设备中仅一端支持 BFD、另一端只支持基本网络层转发时，可在支持端创建**单臂回声 BFD 会话**：支持端主动发送 BFD Echo 报文，对端收到后在网络层直接环回，发送端据是否收到环回报文判断链路连通性。这种方式把检测负担放在单端，适用于与不支持 BFD 的第三方或老旧设备对接。

---
### 5. 联动架构与典型应用

BFD 的联动体系由三层组成：**监测模块（BFD 检测）→ Track 模块 → 应用模块（静态路由、OSPF、IS-IS、BGP、VRRP、策略路由、接口备份等）**。BFD 只负责把会话状态变化上报给 Track，再由应用模块执行路径切换，因此「BFD + 上层联动」才构成完整的高可用方案。

| 联动对象 | 工作机制与价值 |
|---|---|
| 静态路由 | 静态路由无内置检测；与 BFD 绑定后，主路径故障由 BFD 毫秒级感知，主路由失效并切换到备份路由（如双 ISP 出口默认路由主备切换） |
| OSPF | OSPF 先通过 Hello 建邻，再把邻居信息通告给 BFD 建立会话；链路故障时 BFD 先通知 OSPF 邻居 Down，OSPF 立即重算路径，避免等待 Hello 超时 |
| VRRP | 与 VRRP 备份组绑定后，Backup 不必等待 MASTER_DOWN 超时即可快速切换，显著降低网关中断时间 |
| BGP / MPLS / 隧道 | 加速对等体或 LSP 故障感知，支撑快速重路由与保护倒换 |

---
### 6. 分层排障

| 现象 | 排查方向 |
|---|---|
| BFD 会话无法建立 | 两端静态 Local/Remote Discriminator 未交叉对应；绑定对端 IP 或接口错误；未 `commit`；中间网络阻断检测报文；认证或 VPN 实例不一致 |
| 会话频繁 Up/Down | 收发间隔或检测倍数设置过小；链路本身抖动；控制平面 CPU 过载导致报文处理延迟；未开启 `C` 位使控制平面波动影响检测 |
| 动态会话自协商失败 | 应用未先建立邻居（如 OSPF 邻居未 Full）；远端标识符为 0 的报文未匹配到本地会话 |
| BFD 检测到了故障但业务未切换 | 上层应用未绑定 BFD 或 Track 关联错误；静态路由未配置备份路径；VRRP 优先级调整后仍高于对端 |
| 单臂回声不生效 | 对端不支持网络层环回，或中间设备拦截了 Echo 报文 |
| 多应用共用会话参数冲突 | 同一路径只建一个会话，应按最严格应用要求设定间隔与倍数 |
