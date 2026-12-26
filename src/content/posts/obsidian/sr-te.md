---
title: SR-TE
pubDate: 2026-12-25
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, MPLS, 拓扑]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/sr-te.md"
---

### 1. 定位与架构演进

SR-TE（Segment Routing Traffic Engineering）利用多个 SID 的有序组合构造满足带宽、时延、SRLG、必须经过/避开节点等约束的显式路径，实现流量工程。与 MPLS TE 的分布式 RSVP-TE 不同，SR-TE 主流采用**集中式架构**：IGP 扩展泛洪拓扑与标签信息，BGP-LS 将带 SR 标签的拓扑和 TE 信息上报控制器，控制器基于全局 TE 数据库做 PCE 算路，再通过 **PCEP 下发标签栈、NETCONF 下发隧道配置**或 **BGP SR Policy 下发路径**，中间节点无需维护任何隧道状态。

| 对比维度 | SR-MPLS TE | RSVP-TE |
|---|---|---|
| 标签分配 | IGP 扩展分配，每条链路仅一个邻接标签，所有 LSP 共用 | RSVP 扩展逐条 LSP 分配标签，标签与转发表随 LSP 数增长 |
| 控制平面 | 复用 IGP + BGP-LS/PCEP/BGP SR Policy，协议精简 | 需独立 RSVP-TE 软状态信令，定期刷新 Path/Resv |
| 中间节点 | 不感知隧道，仅维护转发表，扩展性强 | 维护隧道状态与资源预留，扩展性差 |
| 路径调整 | 头节点改标签栈即可，无需逐节点下发配置 | 需逐跳信令与状态同步 |

---
### 2. 标签分配、路径表达与转发

#### 2.1 拓扑与标签收集

- 转发器之间建立 IS-IS/OSPF 邻居，IGP 为所有使能 SR 的出接口分配本地动态**邻接标签**（如 R4 指向 R5 的邻接标签 1045），生成该标签对应的转发表；其他节点通过 IGP 泛洪学习该标签但不生成转发表；
- **BGP-LS** 将带 SR 标签信息的网络拓扑、带宽、时延与 SRLG 上报控制器（早期方案也可用 IGP 收集，但受域边界限制，当前主流用 BGP-LS）；
- 控制器也可根据业务 SLA 统一规划 Color 与算路约束。

#### 2.2 严格路径与松散路径

| 路径类型 | SID 组合 | 转发特性 |
|---|---|---|
| 严格显式路径（Strict Explicit） | 主要使用邻接 SID（Adjacency SID） | 标签栈逐跳固定，不支持负载分担，可精确控制每一段链路 |
| 松散显式路径（Loose Explicit） | 邻接 SID + 节点 SID 混合 | 邻接 SID 强制经过指定链路，节点 SID 段按 SPF 最短路并可 ECMP |

数据转发时，转发器根据隧道 LSP 对应的标签栈对报文执行标签操作，并按栈顶标签逐跳查找出接口。若标签栈深度超过设备能力，需由控制器指定**粘连节点**并分配**粘连标签（Binding SID）**把长路径拆为多段逐段转发。

---
### 3. 隧道建立流程

SR-MPLS TE 支持手工显式路径、头节点 CSPF 算路与控制器算路三种方式，控制器算路流程为：

1. 转发器 IGP 建立邻居、分配并泛洪邻接/节点标签，BGP-LS 上报拓扑与 TE 信息至控制器；
2. 控制器基于隧道约束通过 PCE 计算路径，生成标签栈（Segment List）；
3. 控制器通过 **NETCONF** 下发隧道配置，通过 **PCEP** 下发标签栈，也可通过 **BGP SR Policy** 统一下发；
4. 转发器据此建立 SR-MPLS TE LSP（主路径与备路径可对应同一隧道 ID）。

隧道接口典型配置包含 `tunnel-protocol mpls te`、`mpls te signal-protocol segment-routing`、`mpls te pce delegate`（托管给 PCE Server）与 `mpls te path explicit-path`。流量引入方式包括隧道策略、静态路由指向 Tunnel 接口、自动路由（逻辑链路参与 IGP）与策略路由。

#### 3.1 从隧道接口到 SR Policy

早期 SR-MPLS TE 沿用 RSVP-TE 的「隧道接口」概念，存在三项不足：隧道接口与流量导入分离造成引流复杂、性能不高；隧道须预先配置且需明确终点，无法适应终点未知场景；基于隧道接口的 ECMP 受限。SR Policy 取消了隧道接口概念，以 `<headend, color, endpoint>` 标识路径、通过路由着色自动引流，成为当前主流实现。

---
### 4. SR Policy 模型与引流

#### 4.1 层次模型

| 层级 | 标识 | 说明 |
|---|---|---|
| SR Policy | `<headend, color, endpoint>` | 对指定头节点由 `<color, endpoint>` 标识；color 为 32 bit 扩展团体属性，表达业务意图 |
| 候选路径 Candidate Path | `<Protocol-Origin, Originator, Discriminator>` | 携带 Preference，优先级最高且有效者为主路径，次高为热备份 |
| Segment List | 带权重 W | 一个候选路径可含多个 Segment List，按 W1/(W1+W2) 比例负载分担 |
| Binding SID（BSID） | 来源于 SRLB 或 SRGB | 代表某条候选路径，用于标签引流、路径粘连与协议互通；不同 Policy 的 BSID 必须不同 |

#### 4.2 下发方式选择

| 协议 | 定位 |
|---|---|
| BGP（BGP-LS + BGP SR Policy） | **推荐**：BGP-LS 收集拓扑与 Policy 状态、SRLB；BGP SR Policy 下发路径；客户自研控制器无需引入新接口协议，扩展性好 |
| PCEP | 在 SR-MPLS TE 场景较成熟，但厂家隧道模型不统一、互通困难，交互流程较复杂 |
| NETCONF/YANG | 本质是配置下发，性能最差，不推荐用于隧道路径；整体方案中用于下发其他配置 |

#### 4.3 引流方式

- **基于 Color 引流**：通过路由策略给 BGP 路由打 Color 扩展团体，头端依据路由的 Color 与下一跳（Endpoint）迭代到对应 SR Policy；
- **基于 DSCP 引流**：去往同一目的的不同业务（HTTP、FTP 等）若只用 Color 会进入同一路径，此时头端先按 Endpoint 匹配 Policy Group，再按报文 DSCP 迭代到不同 SR Policy，实现更精细的差异化保障；
- **BSID 引流**：头端收到带 BSID 的报文时直接绑定相应 Policy 转发，常用于粘连与跨域场景。

---
### 5. 可靠性与路径保护

| 保护手段 | 作用 |
|---|---|
| TI-LFA FRR | 局部链路/节点保护，基于收敛后路径计算备份，切换快；对显式路径必经节点无效 |
| Anycast FRR | 两台节点发布相同 SID 构造虚拟节点，由 TI-LFA 保护必经节点 |
| Hot-Standby | SR Policy 中不同 Preference 的主/备候选路径形成端到端保护，配合 SBFD/BFD 检测；不能保护宿端 PE 故障 |
| VPN FRR | 源端 PE 预置指向主备 PE 的私网路由并下发 FIB，解决尾节点 PE 故障 |
| 防微环 | IGP 无序收敛产生暂态微环时，通过显式 Repair List/SRH 约束流量 |
| BE 逃生 | 主备 SR Policy 均失效时，VPN 业务可回落到 SR-BE 承载，推荐 Policy 优先、BE 兜底 |

---
### 6. 排障

| 现象 | 排查方向 |
|---|---|
| 控制器算路失败 | BGP-LS 未上报完整拓扑/TE/标签信息；带宽、时延、SRLG 或亲和约束过严导致无可行路径 |
| 标签栈下发后不通 | 邻接 SID 方向或本地有效性错误；标签栈深度超设备上限（需粘连）；SRGB 计算不一致 |
| Policy 未被引流 | 路由未携带正确 Color；Endpoint 与路由下一跳不匹配；候选路径优先级合法性检查未通过 |
| 主备切换异常 | SBFD/BFD 未配置或检测过慢；备候选路径不合法；尾节点 PE 故障需 VPN FRR 而非 Hot-Standby |
| 隧道数量膨胀 | 端到端全互联 Policy 在大规模网络中可达 5～10K，应在路径控制力与可维护性之间平衡 |
