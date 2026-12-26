---
title: MPLS-TE
pubDate: 2026-12-25
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, IS-IS, MPLS, LDP, 拓扑]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/mpls-te.md"
---

### 1. 流量工程的产生与设计目标

#### 1.1 最短路径转发的局限

传统 IP 网络由 IGP 按链路开销计算最短路径，所有去往同一目的地的流量都沿同一条最短路转发，丝毫不在意链路实际带宽与负载。结果是热点路径拥塞而冗余链路长期空闲，语音、视频、金融专线等关键业务无法获得确定的带宽与路径保障。网络工程是「按需求新建网络」，而**流量工程（Traffic Engineering）**是在既有网络上通过动态监控流量、设备负载与资源约束，把不同业务合理分配到不同路径上，实现「缓堵保畅」。

#### 1.2 MPLS TE 的定位

MPLS TE（MPLS Traffic Engineering）在 MPLS 转发面上叠加约束计算与资源预留：建立**基于约束的 LSP（CR-LSP）**，把满足带宽、路径、亲和属性等条件的 LSP 捆绑为虚拟的 MPLS TE 隧道，再把特定流量引入隧道转发。1999 年 RFC 2702 奠定了其需求框架，主要价值包括：

| 能力 | 说明 |
|---|---|
| 路径规划 | 通过显式路径指定必须经过或避开的节点，摆脱纯最短路约束 |
| 带宽保证 | 沿路径逐跳预留带宽，为关键业务提供端到端 QoS 保障 |
| 流量调优 | 按业务特征把流量分担至空闲链路，提升全网资源利用率 |
| 故障保护 | 提供端到端备份路径与局部快速重路由（FRR），缩短中断时间 |
| 优先级与抢占 | 高优先级业务可抢占低优先级隧道的预留资源 |

主流实现为 **RSVP-TE**（RFC 3209 扩展），CR-LDP 虽较简单但基本未在现网部署。

---
### 2. 四大功能组件与实现流程

MPLS TE 的运行由四个组件串联完成：

1. **信息发布组件**：扩展 OSPF-TE / IS-IS-TE 泛洪链路状态、TE Metric、带宽、管理组与 SRLG，在头节点生成独立的 **TEDB（流量工程数据库）**；
2. **路径计算组件**：头节点基于 TEDB 运行 **CSPF（约束最短路径优先）**，先裁剪不满足约束的链路，再计算满足约束的最短路径；
3. **路径建立组件**：通过 **RSVP-TE** 沿计算出的路径逐跳检查并预留资源、分发标签，建立 CR-LSP；
4. **报文转发组件**：采用静态路由、自动路由、策略路由或隧道策略把业务流量引入 TE 隧道，此后按 MPLS 标签转发。

**TEDB 与 LSDB 的区别**：两者来源相同（均为 IGP 泛洪产物），但内容上 TEDB 额外包含带宽、颜色、SRLG 等 TE 属性；功能上 LSDB 服务于 IGP 最短路径计算，TEDB 服务于 CR-LSP 约束路径计算，二者是相互独立的数据库。

---
### 3. 信息发布：TE 属性与泛洪

| 属性 | 作用 |
|---|---|
| 链路状态信息 | 接口 IP、链路类型、IGP Cost 等基础信息 |
| TE Metric | 独立于 IGP Metric 的流量工程度量，缺省采用 IGP Metric；一旦使能 TE Metric，IGP Metric 在 TE 算路中失效；配置在隧道入口，仅影响本地选路 |
| 带宽信息 | 最大可预留带宽（Maximum Reservable Bandwidth）、BC（带宽约束）与 CT（Class Type）；DS-TE 将带宽划分为最多 8 个 CT0～CT7 与对应 BC0～BC7，非 DS-TE 场景使用 CT0 与 BC0 |
| 管理组（链路颜色） | 32 bit 属性向量，由管理员按需赋予链路含义（带宽等级、时延、业务类型等），随 IGP-TE 泛洪 |
| 亲和属性与掩码 | 隧道侧 32 bit 期望属性向量及掩码，掩码为 0 的位不限制链路管理组；掩码为 1 的位若亲和属性为 0 则链路管理组也须为 0，亲和属性为 1 则链路管理组至少有一位为 1 |
| SRLG | 共享风险链路组，共享同一物理资源（如同一光缆）的链路集合，组内链路同时失效，用于避免主备路径落在同一风险域 |

TE 信息的泛洪在 IGP 本身状态变化、链路生效/失效、链路属性（Cost、管理组等）变化，以及带宽变化超过阈值时触发；为避免大量隧道批量建立时频繁泛洪，链路带宽变化支持按**泛洪阈值**（如 10%）触发。IS-IS 使用 TE Metric 需要 Wide Metric（TLV 135，度量范围扩展至 24 bit），而 Narrow Metric 仅 6 bit（0～63）难以满足大型 TE 需求。

---
### 4. 路径计算：CSPF 与显式路径

#### 4.1 CSPF 算法过程

CSPF 只在 **LSP 头节点**运行，与每台路由器都跑 SPF 的 IGP 不同：

1. 按隧道属性（带宽、亲和属性、SRLG 等）对 TEDB 中的链路进行**裁剪**，删除不满足约束的链路与节点；
2. 在裁剪后的拓扑上运行 SPF 算法，求出到目的节点的最短路径；
3. 若存在多条等价路径，进行**最高仲裁（tie-breaking）**：`Most-fill` 选已用带宽/最大可预留带宽比值最大的链路以收拢流量、`Least-fill` 选比值最小的链路以均衡负载、`Random` 随机选取使 LSP 分布均匀（缺省）；Most-fill/Least-fill 仅在两条链路利用率差超过 10% 时生效，否则退化为 Random。

#### 4.2 显式路径

显式路径（Explicit Path）由用户手工指定 LSP 必经或避开的节点，是 MPLS TE 可运营性的核心：

- **严格下一跳（strict）**：相邻两节点必须直连，路径完全固定，通过 ERO（Explicit Route Object）携带；
- **松散下一跳（loose）**：两节点之间允许经过其他路由器，只约束必经点；
- 两者可混合使用，并结合 Include/Exclude 控制经过或绕开特定节点。

---
### 5. 路径建立：RSVP-TE 与 CR-LSP

#### 5.1 RSVP-TE 消息与软状态

RSVP-TE 是**软状态信令协议**，通过消息定时刷新维持节点上的资源预留状态（PSB 路径状态块与 RSB 预留状态块）：

| 消息 | 方向与用途 |
|---|---|
| Path | 由 Ingress 向下游发送，携带 ERO、带宽、优先级等，沿途创建 PSB 并记录路径信息 |
| Resv | 由 Egress 逆向返回，携带分配的标签与资源预留信息，沿途创建 RSB 完成资源预留 |
| PathErr / ResvErr | 分别向上游 / 下游通告处理错误 |
| PathTear / ResvTear | 拆除路径状态与预留资源 |

扩展对象包括 `Label_Request`、`Label`、`Explicit_Route (ERO)`、`Record_Route (RRO，记录实际途经 LSR 用于防环与诊断)`、`Session_Attribute`（建立/保持优先级、预留风格、亲和属性、FRR 请求等）、`Sender_Template`、`Filter_Spec`、`Session`、`Flowspec` 等。支持 DoD（下游按需）标签分配与 **Make Before Break**（先建新隧道、流量切换后再拆旧隧道），避免抢占或重优化时丢包。

#### 5.2 隧道会话与双向性

RSVP 会话由五元组 `{Sender Address, LSP ID, Endpoint Address, Tunnel ID, Extended Tunnel ID}` 唯一标识。资源预留风格中 **SE（Share Explicit）** 允许除 LSP ID 外五元组基本一致的多个 LSP 共享同一会话的带宽资源，这是 MBB 中重合链路不重复占带宽的基础；**FF（Fixed Filter）** 则为每条 LSP 独立预留。

MPLS TE Tunnel 是**单向的**，双向互访需建立两条方向相反的隧道。若两条独立隧道互不相干，一端倒换无法及时通知另一端，因此可部署**双向关联 LSP**（通过 Tunnel ID 与 Ingress LSR ID 将正反 LSP 首尾绑定，一端故障可通知另一端同步倒换）或**静态双向共路 LSP**（手工配置正反标签与带宽，两方向转发表互相感知，两个方向均满足才 Up，时延与抖动更一致）。

---
### 6. 流量引入 TE 隧道

TE 隧道建立后不像 LDP LSP 那样自动承载流量，必须显式引流：

| 方式 | 机制 | 适用场景 |
|---|---|---|
| 静态路由 | 把静态路由出接口或下一跳指向 TE Tunnel 接口，支持递归静态路由 | 少量精确目的网段，配置简单但工作量大 |
| 自动路由（Auto Route） | 将 TE 隧道看作逻辑链路参与 IGP 计算 | 大规模自动化引流 |
| — 转发捷径（IGP Shortcut） | 不向邻居发布 TE 链路，**仅隧道首节点**可用，度量可设 absolute 或 relative | 只影响本地选路 |
| — 转发邻接（Forwarding Adjacency） | 将 TE 链路发布给邻居，**所有节点**均可用；要求隧道首尾在同一区域 | 全网共享隧道 |
| 策略路由（PBR） | 匹配 ACL 的报文直接从指定 Tunnel 接口转发，不改路由表 | 按业务精细化引流 |
| 隧道策略（Tunnel Policy） | L2/L3VPN over TE 中通过 `tunnel select-seq cr-lsp` 选择 CR-LSP 隧道并迭代 | VPN 业务承载 |

---
### 7. 可靠性：路径保护、FRR 与故障检测

#### 7.1 端到端路径保护（CR-LSP 备份）

在同一隧道的首尾节点间建立主、备 CR-LSP：

- **热备份（Hot-standby）**：主 CR-LSP 建立成功后立即创建备份 CR-LSP，配合 BFD 最快可在 **50 ms** 内切换；主备均故障时还可触发自动计算的**逃生路径（best-effort）**；
- **普通备份（Ordinary Backup）**：主 CR-LSP 失败后才发起备份 CR-LSP 创建，创建成功再切换，不支持逃生路径，收敛较慢。

#### 7.2 局部保护（TE FRR）

路径保护需要等待首节点感知故障、IGP 重收敛、CSPF 重算与新 CR-LSP 建立，速度较慢。FRR 在故障点邻近处预先建立局部备份，实现 **50 ms 内**切换，再由首节点完成端到端重优化。

关键角色与概念：**PLR（Point of Local Repair）** 是备份 CR-LSP 的入节点，必须位于主 LSP 上且非出节点；**MP（Merge Point）** 是备份与主 LSP 的汇聚点；**NHop** 为 PLR 的下一跳、**NNHop** 为下下一跳。备份 LSP 终点为 NHop 形成**链路保护**，为 NNHop 形成**节点保护**。

| 保护模式 | 备份隧道 | 特点 |
|---|---|---|
| One-to-one Backup（Detour CR-LSP） | 每个 PLR 自动为每条主 LSP 创建专属 Detour，与主 LSP 同隧道 | 转发仅一层标签，配置简单灵活；但各节点均需维护备份状态、占带宽多、扩展性差 |
| Facility Backup（Bypass CR-LSP） | 一条旁路隧道可同时保护多条主 LSP，与主 LSP 属不同隧道 | 转发需两层标签嵌套（PLR 先压入 MP 分配的内层标签，再压入 Bypass 外层标签，PHP 弹出外层）；资源占用少、扩展性好，是业界主流 |

FRR 实现五步：主备 CR-LSP 建立 → 绑定旁路隧道（在 NHLFE 中记录 Bypass 信息）→ 故障检测 → 流量切换（清除 Local Protection Desired 标志、更新出接口/ERO/RRO）→ 回切。配置局部保护后，PLR 向上游发送携带 `Code=25 Notification / Subcode=3 Tunnel locally repaired` 的扩展 PathErr，通知主隧道已被局部修复、无需拆除而需重优化；同时 PLR 沿备份路径继续发送 Path、MP 周期向下游发送 Path 维持软状态。

#### 7.3 故障检测与隧道保护组

检测手段包括物理层 APS、PPP/HDLC Keepalive、**RSVP Hello**（RFC 3209，Hello Request/Ack，连续三次无回应判定邻居丢失）、**BFD for TE CR-LSP**（绑定 CR-LSP 端到端快速检测，常与 Hot-standby 配合）与 **BFD for RSVP**（RSVP 邻居间存在二层设备时触发 TE FRR 切换）、MPLS OAM。

**MPLS TE 隧道保护组**提供双向隧道的端到端保护：主隧道与保护隧道须同入节点、同目的地址，均为双向关联 LSP 或静态双向共路 LSP，通过 Tunnel ID 绑定，支持手动/自动倒换与 WTR 回切；保护隧道不能被其他保护隧道嵌套且不能使能 TE FRR，其带宽等属性可与主隧道不同，这是与 CR-LSP 备份的重要区别。

---
### 8. 高级特性

| 特性 | 机制 |
|---|---|
| 隧道优先级与抢占 | 8 级优先级 0～7（值越小越高），分建立优先级与保持优先级；新建隧道建立优先级高于已有隧道保持优先级时触发抢占。硬抢占直接拆除低优先级隧道会丢包；软抢占置位 `Preemption pending`，低优先级隧道按 MBB 先建新路径、切换后再拆旧路径 |
| 隧道重优化 | 缺省关闭，按周期自动触发或手工触发 CSPF 发现更优路径后按 MBB 切换；FF 风格与显式路径隧道不支持重优化，需 SE 风格实现重合链路带宽共享 |
| 自动带宽调整 | 按采样频率统计每条 LSP 流量，取应用频率内的最大采样带宽作为新预留带宽建立新 LSP，成功后切流拆旧；变化未达调整阈值则不触发 |
| 负载分担 | 支持多条 TE 隧道间等价（逐流为主）或非等价（按带宽比例/负载分担值）分担；TE 隧道与 IGP 路由之间不支持负载分担 |

---
### 9. 分层排障

| 现象 | 排查方向 |
|---|---|
| TE 隧道无法建立 | IGP-TE 未泛洪 TE 信息或 TEDB 不完整；IS-IS 未启用 Wide Metric；CSPF 因带宽、亲和属性或 SRLG 裁剪后无可用路径；RSVP-TE 未在接口使能；显式路径 strict 跳数不直连 |
| 隧道 Up 但无流量 | 未配置引流（静态/Auto Route/PBR/隧道策略）；递归静态路由下一跳不可达；转发邻接首尾不在同一区域 |
| 高优先级隧道抢占导致丢包 | 使用软抢占 + MBB 可避免；检查建立/保持优先级配置 |
| FRR 切换失败 | PLR/MP 绑定未成功、Bypass 隧道带宽不足或路径不满足保护类型、Hello/BFD 检测未使能 |
| 主备同时故障 | 未配置 Hot-standby 逃生路径，或主备路径落在同一 SRLG 内 |
| 频繁重优化/振荡 | 重优化周期过短、带宽泛洪阈值过低导致 TEDB 频繁刷新 |
