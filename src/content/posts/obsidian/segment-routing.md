---
title: Segment-Routing
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, MPLS, LDP, IPv6]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/segment-routing.md"
---

### 1. 产生背景：从网络适配业务到业务驱动网络

#### 1.1 传统 MPLS 控制平面的负担

LDP 本身没有算路能力，只能依附 IGP 的最短路径建立 LSP，且需与 IGP 同步，否则容易出现转发黑洞；设备间还要交互大量 LDP 会话与标签消息维持状态。RSVP-TE 虽支持显式路径与带宽预留，但配置复杂、不支持负载分担，且每台中间节点都要维护每条 LSP 的软状态与资源预留，通过大量 RSVP 报文刷新，控制平面扩展性差。

#### 1.2 SR 的设计思想

Segment Routing（段路由，SR）以**源路由（Source Routing）**重构路径控制：把网络路径拆分为若干「段（Segment）」，为段与转发节点分配段标识 SID；头节点把有序的 **Segment List** 直接编码进报文头部，中间节点只需按栈顶段执行转发指令，无需逐跳信令维护隧道状态。它基于现有协议扩展实现，不更换硬件即可从 IP/MPLS 平滑演进，并同时支持分布式（IGP 算路）与集中式（控制器算路）控制，实现「应用提出 SLA 诉求（时延、带宽、丢包）→ 控制器收集全局拓扑与资源 → 计算显式路径 → 头端下发 SR Policy」的业务驱动网络闭环。

| 优势 | 体现 |
|---|---|
| 简化控制面 | 扩展 IGP/BGP 分发标签，去除 LDP 与 RSVP-TE，减少协议种类与状态维护 |
| 保留转发面 | SR-MPLS 直接复用现有 MPLS 标签转发，现网设备软件升级即可部署 |
| 高扩展性 | 中间节点不感知隧道、不维护路径状态，标签数量与全网节点/邻接数同量级而非 LSP 数 |
| 快速保护 | 结合 TI-LFA 可在任意拓扑下提供链路与节点保护，切换达毫秒级 |
| 业务可编程 | 头端按业务 SLA 编排段序列，天然适配 SDN 控制器与应用协同 |

---
### 2. 核心概念：Segment、SID 与源路由

- **Segment**：节点收到报文后要执行的指令，例如「沿最短路径到达 R4（可 ECMP）」「从 R4 的 GE0/0/2 接口转发出去」；
- **SID（Segment ID）**：段的标识符，形式取决于数据平面——SR-MPLS 使用 MPLS 标签，SRv6 使用 128 bit IPv6 地址；
- **Segment List**：一个或多个 SID 构成的有序列表，代表一条完整转发路径；
- **源路由**：源节点把 Segment List 压入报文头部，沿途节点按栈顶段转发；栈顶 SID 是本节点标识时弹出并执行对应动作，否则按 ECMP 转发至下一跳。

| 段分类 | 标识对象 | 生成方式 | 可见性与有效性 |
|---|---|---|---|
| Prefix Segment | 网络中某个目的地址前缀 | 手工配置，经 IGP 扩散 | 全局可见、全局有效 |
| Node Segment | 特殊 Prefix Segment，标识特定节点（通常以 Loopback 前缀发布） | 同上 | 全局可见、全局有效，支持 ECMP |
| Adjacency Segment | 网络中某条邻接（出接口/下一跳） | 节点通过 IGP 动态分配 | 全局可见、**本地有效**（由分配该 SID 的节点执行），位于 SRGB 之外 |

#### 2.1 SRGB 与标签计算

SRGB（Segment Routing Global Block）是为 SR-MPLS 预留的全局标签集合，每台设备通过扩展 IGP 通告自身的 SRGB 与 Prefix SID **索引（Index）**。各接收节点按「本设备 SRGB 起始值 + Index」独立计算入站/出站标签，因此不同设备的 SRGB 可以不同，但**实际部署建议全网统一 SRGB** 以简化运维与故障定位。例如目的节点发布 Index=30，SRGB 分别为 16000～17000 与 20000～21000 的两台设备计算出入站标签 16030 与 20030，沿路径逐跳 Swap 即可抵达目的。

---
### 3. IGP 扩展与 SID 分发

SR-MPLS 依赖扩展的 OSPF/IS-IS 泛洪拓扑、前缀、SRGB 与标签信息：

| 协议 | 关键扩展 |
|---|---|
| OSPF for SR-MPLS | 通过 Type 10 Opaque LSA 携带 SR-Algorithm TLV、SID/Label Range TLV、SID/Label Sub-TLV、SRMS Preference TLV，并在 Extended Prefix / Extended Link Opaque LSA 中携带前缀与邻接 SID |
| IS-IS for SR-MPLS | 在 TLV 135（Extended IPv4 Reachability）、TLV 235/236/237（多拓扑与 IPv6 可达性）中携带 Prefix-SID Sub-TLV；在 TLV 22/23/141 中携带 Adj-SID Sub-TLV |

邻接标签由使能 SR 的节点为每条 IGP 出接口分配本地动态标签，经 IGP 泛洪给全网；**只有分配该标签的节点生成对应的标签转发表**，其他节点仅学习其存在，这使标签转发表规模与链路数同量级。

---
### 4. 数据平面：SR-MPLS 与 SRv6 的分野

SR 架构定义了两种数据平面：

| 维度 | SR-MPLS | SRv6 |
|---|---|---|
| 转发面 | 复用 MPLS 标签转发 | 基于 Native IPv6 转发，使用 SRH 扩展头 |
| SID 形式 | MPLS 标签（20 bit） | 128 bit IPv6 地址 |
| 段序列承载 | 标签栈，栈顶为待处理段，处理后弹出 | SRH 中的 Segment List，配合 Segments Left 与 IPv6 DA，段不弹出、支持路径回溯 |
| 部署方式 | 现有 IP/MPLS 网络增量部署 | 需 IPv6 承载，网络编程能力更强 |
| 可编程空间 | 标签栈深度有限，扩展元数据困难 | Segment List、128 bit SID 分段、可选 TLV 三层编程空间 |

**标签栈与粘连标签**：标签栈是有序标签集合，标识完整 LSP；当路径所需标签深度超过设备支持上限时，控制器在合适的**粘连节点**分配**粘连标签（Binding SID, BSID）**压入栈底，把长路径拆分为多段标签栈逐段转发，实现跨域与大规模显式路径。

---
### 5. SR Policy 框架

RFC 8402 定义 **SR Policy** 为一段有序的段列表及其计算、生成、维护与引流的完整框架，是当前 SR 的主流实现方式，且**没有传统隧道接口概念**。

#### 5.1 标识模型

一个 SR Policy 由三元组 **`<headend, color, endpoint>`** 唯一标识；对指定头节点则由 `<color, endpoint>` 标识：

- **headend**：策略生成节点，通常全局唯一 IP；
- **color**：32 bit 扩展团体属性，表达业务意图（如低时延、大带宽、高可靠）；
- **endpoint**：策略目的地址，通常全局唯一 IP。

一个 SR Policy 可包含多个**候选路径（Candidate Path）**，每个候选路径由 `<Protocol-Origin, Originator, Discriminator>` 唯一确定并携带 **Preference（优先级）**，优先级最高的有效候选路径为主路径，次高为备份路径；候选路径下可挂一个或多个 **Segment List**，各带权重 W 实现按权重负载分担。每条候选路径还可定义 **BSID**（来源于 SRLB 或 SRGB，需预规划且不同 Policy 不共用），用于标签流量引流、路径粘连与不同隧道协议互通场景。

#### 5.2 生成与下发方式

| 方式 | 特点 |
|---|---|
| 转发器算路 | 基于 IGP 的 SPF（BE）或头节点 CSPF（TE） |
| 静态配置 | CLI / NETCONF 显式指定 Segment List |
| 控制器算路 | BGP-LS 收集拓扑与 TE 信息 → 控制器 PCE 集中算路 → **BGP SR Policy**（推荐，协议统一、扩展性好）或 PCEP 下发标签栈；NETCONF 侧重配置下发，性能最差不推荐用于隧道路径 |

**BGP SR Policy 典型业务流程**：① 控制器经 BGP-LS 收集拓扑、带宽、时延与标签信息；② 经 NETCONF 向 Egress 下发出口策略，给特定路由打 Color 扩展团体；③ Egress 通过 MP-BGP 把着色路由传给 Ingress；④ 控制器经 BGP IPv6 SR Policy 向头端下发 Policy（NLRI 为 `<Distinguisher, Policy-Color, Endpoint>`，携带 Tunnel Encapsulation Attribute）；⑤ 头端依据路由的 Color + 下一跳（Endpoint）迭代到对应 SR Policy，引流并封装报文转发。

---
### 6. 路径类型与流量导入

按序组合 Prefix/Node SID 与 Adjacency SID 可构造任意路径：

| 组合方式 | 路径特性 |
|---|---|
| 仅 Prefix/Node SID | 由 IGP SPF 沿最短路径转发、支持 ECMP，路径非固定，头端无法控制逐跳 |
| 仅 Adjacency SID | 严格指定每一条邻接，形成严格显式路径（Strict Explicit），不支持负载分担 |
| Adjacency SID + Node SID | 强制经过指定邻接，其余段落按最短路径或 ECMP，形成松散显式路径（Loose Explicit） |

**SR-BE（Best Effort）** 使用单个 Node/Prefix SID 沿 IGP 最短路径转发，引流方式为隧道策略、静态路由下一跳迭代、BGP 公网路由下一跳迭代；**SR-TE / SR Policy** 使用多个 SID 组合满足约束，引流方式为隧道策略、静态路由指向 Tunnel 接口、自动路由、策略路由，以及 SR Policy 的 Color 与 DSCP 引流。

---
### 7. 保护与检测体系

| 保护层次 | 技术 | 机制与边界 |
|---|---|---|
| 局部保护 | **TI-LFA FRR** | Topology-Independent LFA，基于收敛后路径预先计算无环备份路径，支持任意拓扑的链路与节点保护（优先计算节点保护，因节点保护必然覆盖链路保护）；但对显式路径中的必经节点（首尾与约束节点）故障无法生成保护 |
| 局部保护 | **Anycast FRR** | 两台设备发布相同 Anycast SID，构造虚拟节点并由 TI-LFA 计算虚拟节点备份下一跳，解决必经节点故障保护 |
| 端到端保护 | **Hot-Standby** | SR Policy 中主、备候选路径（优先级不同）形成端到端保护，配合 SBFD/BFD 检测；但无法保护隧道宿端 PE 故障 |
| 尾节点保护 | **VPN FRR** | 源端 PE 预置指向主备 PE 的私网备份路由并下发 FIB，结合远端 PE 故障快速探测，在 VPN 路由收敛前切换；Anycast FRR 与镜像保护也可用于尾节点，但配置复杂现网较少 |
| 瞬态防护 | **防微环** | IGP 各节点独立计算导致无序收敛时产生暂态微环，通过显式 SRH/Repair List 约束流量按收敛后路径转发 |
| 检测 | SBFD / BFD | 毫秒级检测 SR Policy 或隧道连通性，触发保护切换 |

SR-MPLS 故障保护通常分层组合：TI-LFA FRR 保护本地链路/节点、Hot-Standby 保护端到端路径、VPN FRR 保护尾节点 PE。

---
### 8. 典型应用场景

SR 主要面向广域 IP 承载网、金融云骨干、运营商城域/骨干与 SD-WAN 场景，用于替代 LDP + RSVP-TE 组合，承载 L3VPN、L2VPN、Native IP 等业务，并通过控制器按业务 SLA 划分大带宽、低时延、低丢包路径。

---
### 9. 分层排障

| 现象 | 排查方向 |
|---|---|
| SID 无法泛洪或 LSP 未建立 | IGP 未使能 SR、SRGB 冲突或标签耗尽；IS-IS 未用 Wide Metric；Prefix SID Index 重复；邻接 SID 仅本地有效却跨节点引用 |
| SR-BE 不通 | IGP 最短路径不可达；SRGB 计算出的出站标签与下游入站标签不一致；引流未指向 SR-BE 目的地址 |
| SR-TE / Policy 不生效 | Color 扩展团体未正确下发或传递；Endpoint 与路由下一跳不匹配；候选路径优先级/有效性不合格；Segment List 中 Adjacency SID 方向错误 |
| 标签栈超深导致转发失败 | 超过设备标签栈深度上限，需配置粘连标签与粘连节点 |
| TI-LFA 未生成备份 | 拓扑不满足无环备份条件，或故障对象为必经节点（需 Anycast FRR 或端到端保护） |
| 业务切换慢 | 未启用 SBFD/BFD 或 Hot-Standby/VPN FRR 分层保护 |
