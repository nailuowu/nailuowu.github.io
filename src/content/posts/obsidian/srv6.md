---
title: SRv6
pubDate: 2026-12-25
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, VLAN, MPLS, LDP]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/srv6.md"
---

### 1. 产生背景与核心优势

Segment Routing 架构自设计之初就规划了两种数据平面：**SR-MPLS** 复用现有 MPLS 标签转发，可在 IP/MPLS 网络上增量部署；**SRv6（Segment Routing over IPv6）** 以 Native IPv6 为转发面，通过 IPv6 路由扩展头承载段列表。MPLS 虽实现了灵活承载，但带来跨域互通复杂（MPLS VPN Option A/B/C）、难以进入数据中心、封装可扩展性不足（难以承载 SFC 与 IOAM 所需元数据）等问题；IPv4 地址耗尽又加速了 IPv6 演进，SR 与 IPv6 的结合由此而生。

SRv6 的核心价值在于**网络编程**：把表达网络功能的指令嵌入 128 bit IPv6 地址中，使网络像计算机一样按「程序（Segment List）」执行转发与业务动作，将业务部署从月级降到天级、把跨域协同部门从 5+ 降到 1、业务配置点从 6+ 降到 2，且中间节点无需感知新业务。

| 优势 | 说明 |
|---|---|
| 协议极简 | 仅依赖 IPv6 与扩展 IGP（IS-IS/OSPFv3）+ BGP，去除 LDP、RSVP-TE 与 MPLS 跨域复杂性 |
| 端到端跨域 | 只需业务网络两端使能 SRv6，中间节点无需改造，自动化无缝连接 |
| 网络可编程 | 128 bit SID 可灵活分段，SRH 可选 TLV 可携带元数据，支持 SFC、IOAM、切片、APN6 |
| 兼容演进 | 先以 SRv6 BE 快速开通，再按需升级中间节点部署 SRv6 Policy |

---
### 2. SRH：结构与三层编程空间

RFC 8754 定义 **SRH（Segment Routing Header）** 为 IPv6 路由扩展头（基本报头 `Next Header = 43`，SRH 中 `Routing Type = 4`）。主要字段包括：

| 字段 | 含义 |
|---|---|
| Next Header / Hdr Ext Len | 下一个扩展头或上层协议 / SRH 长度 |
| Routing Type = 4 | 标识 SRH |
| Segments Left（SL） | 剩余待处理段数，类似程序计数器 PC，指向当前正在执行的 SID |
| Last Entry | Segment List 中最后一个有效元素的索引 |
| Flags / Tag | 标记位与标签，用于 PSP/USP/USD 等附加行为 |
| Segment List[0..n] | 128 bit IPv6 地址形式的有序 SID 列表 |
| Optional TLV objects | 变长可选 TLV，可承载业务元数据 |

SRH 提供三层可编程空间：**第一层** Segment List 组合多个 Segment 形成路径（类似 MPLS 标签栈）；**第二层** 128 bit SID 可灵活划分 Locator/Function/Arguments 且各段长度可变（远胜 MPLS 定长 20 bit 标签）；**第三层** 紧随 Segment List 的可选 TLV，可在转发面封装非规则类信息。

---
### 3. SRv6 SID：Locator、Function 与 Arguments

SRv6 Segment 即 **SRv6 SID**，为 IPv6 地址形式，格式 `Locator:Function:Arguments`，总长满足 `L + F + A ≤ 128`，不足 128 bit 时以 0 补齐；无 Arguments 时简化为 `Locator:Function`。它类似计算机指令：Locator 对应寻址，Function 对应操作码（Opcode），Arguments 对应操作数。

| 组成 | 作用 |
|---|---|
| Locator | 标识网络节点的位置，具备**可路由、可聚合**属性；节点配置 Locator 后生成一条 Locator 网段路由并经 IGP 在 SR 域内扩散，本节点所有 SID 均可由该路由到达；一般要求在 SR 域内唯一（Anycast 等特殊场景除外） |
| Function | 标识节点要执行的转发动作，如 End、End.X、End.DT4 等；可静态配置 Opcode 或由 IGP 动态分配 |
| Arguments | 可选参数字段，供特定功能使用，配置 `args` 预留后静态/动态 SID 不占用该段 |

常见 SRv6 SID 类型：

| SID | 作用 | 类比 SR-MPLS / 用途 |
|---|---|---|
| End SID | 标识目的节点，把下一个 SID 复制到 IPv6 DA 并查表转发 | 类似 Node SID，全局可见、本地有效 |
| End.X SID | 三层交叉连接，按指定出接口与下一跳转发 | 类似 Adjacency SID，标识某条链路 |
| End.DT4 / End.DT6 | 解封装 IPv6 头，在指定 IPv4/IPv6 VPN 实例路由表转发 | L3VPNv4/v6 标识 VPN 实例，等价于 VPN 标签 |
| End.DX4 / End.DX6 | 解封装报文，从指定三层邻接转发到 CE | L3VPN 指定邻接转发 |
| End.DX2 | 解封装报文，从指定二层出接口转发 | L2VPN（EVPN VPWS） |

静态配置 SID 时 SID 只占用 Function 中的静态段（静态段取值从 1 开始），动态分配时占用动态段与静态段（动态段从 1 开始）；Locator 可通过 `static` 与 `args` 指定静态段与参数段长度，从而规划可用 Opcode 数量。

---
### 4. 节点角色与 SRH 处理过程

RFC 8754 定义三类节点：

| 节点 | 行为 |
|---|---|
| **SR Source Node（源节点）** | 生成 SRv6 报文，把流量引导到 Segment List、封装 SRH；若列表只有单 SID 且无需 TLV，可直接把 IPv6 DA 设为该 SID |
| **Transit Node（中转节点）** | IPv6 DA 不是本地 SID 也不是本地接口地址，按普通 IPv6 路由表转发，**不处理 SRH**；可以是普通 IPv6 节点 |
| **SR Segment Endpoint Node（Endpoint 节点）** | IPv6 DA 是本地配置的 SID，查 My Local SID 表执行对应指令：将 SL 减 1，把 SL 指向的下一个 SID 复制到 IPv6 DA，继续执行 |

SRH 从下往上逆序操作：`Segment List[n]` 是第一个执行的 SID，`SL=n` 时 IPv6 DA = `Segment List[n]`；每经过一个 Endpoint 节点，SL 减 1、IPv6 DA 更新为 `Segment List[SL-1]`。与 SR-MPLS 标签逐跳弹出不同，**SRv6 SRH 中的 Segment 经过节点后不会被弹出，因此 SRv6 报文头可做路径回溯**，为随流检测与故障定位提供条件。

---
### 5. SRv6 指令集与附加行为

#### 5.1 Endpoint 与源节点行为

Endpoint 指令命名遵循组合规则：`End` 表示终止当前指令、SL 减 1 并取下一 SID；`X` 指定三层接口转发；`T` 查指定路由表转发；`D` 解封装外层 IPv6 头；`V` 按 VLAN 查表；`U` 按单播 MAC 查表；`M` 查二层转发表组播；`B6` 应用指定 SRv6 Policy；`BM` 应用指定 SR-MPLS Policy。

源节点行为主要包括：

| 行为 | 说明 |
|---|---|
| H.Insert / H.Insert.Red | 在原生 IPv6 报文中插入 SRH / Reduced SRH 后查表转发 |
| H.Encaps / H.Encaps.Red | 为 IP 报文封装外层 IPv6 头与 SRH / Reduced SRH |
| H.Encaps.L2 / H.Encaps.L2.Red | 为二层帧封装 IPv6 头与 SRH / Reduced SRH |

Reduced SRH 与标准 SRH 的区别是 Segment List 不包含已经存在于 IPv6 目的地址中的第一个 Segment，可节省报文开销。

#### 5.2 Flavors 附加行为

| Flavor | 执行位置与动作 |
|---|---|
| PSP（Penultimate Segment Pop） | 倒数第二个 Endpoint 节点移除 SRH |
| USP（Ultimate Segment Pop） | 最后一个 Endpoint 节点移除 SRH |
| USD（Ultimate Segment Decapsulation） | 最后一个 Endpoint 节点解封装外层 IPv6 报文头 |

Flavors 可组合定义（如 End SID 同时带 PSP 与 USP），附着于 End、End.X、End.T 等指令。

---
### 6. 两种转发模式：SRv6 BE 与 SRv6 Policy

| 模式 | 机制 | 特点 |
|---|---|---|
| **SRv6 BE** | 仅用单个业务 SID（如 End.DT4）作为 IPv6 目的地址，依赖 IGP 发布的 Locator 路由按最短路径尽力而为转发，正常不含 SRH | 部署最简单，适合早期快速开通与 Policy 逃生路径 |
| **SRv6 Policy** | 头端封装 SRH 与有序 SID 列表，显式指定路径与网络功能 | 支持 TE、SLA 保障、业务编程 |

**Locator 扩散**：两种模式都要求节点具备 Locator 路由，通常通过扩展 IGP（IS-IS 或 OSPFv3）在 SR 域内扩散；IS-IS 基于 TLV 扩展、对 SRv6 支持更全面，是大型承载网首选。

**L3VPNv4 over SRv6 BE 转发逻辑**：Egress PE 为 VPN 分配 End.DT4 VPN SID（如 `B8::D100`）并随 BGP VPN 路由发布；Ingress PE 查 VPN 路由得到该 SID，封装 IPv6 头（DA = VPN SID）后按 Locator 路由转发；中间节点仅做普通 IPv6 转发；Egress PE 命中 Local SID 表执行 End.DT4，解封装并在对应 VRF 中查表转发给 CE。

---
### 7. SRv6 Policy 模型、下发与引流

#### 7.1 标识与层次

SRv6 Policy 由三元组 **`<headend, color, endpoint>`** 唯一标识（指定头节点时为 `<color, endpoint>`）；包含多个候选路径（Candidate Path），每个候选路径由 `<Protocol-Origin, Originator, Discriminator>` 标识并带 Preference，优先级最高有效者为主路径、次高为备份；候选路径下可挂一个或多个带权重的 Segment List 实现负载分担。BSID 用于代表某条策略路径，支撑粘连与引流。

#### 7.2 控制器下发流程

华为方案中依赖 **iMaster NCE-IP**：① 通过 **BGP-LS** 收集 IS-IS/OSPFv3 拓扑、前缀、Locator 与 SID 信息，并上报 SRv6 Policy 状态；② 控制器按业务 SLA 集中算路，经 **BGP IPv6 SR Policy** 邻居向头端下发策略（BGP 路由表呈现为 `[distinguisher][color][endpoint]`，携带 Tunnel Encapsulation Attribute，Tunnel Type=SR Policy）；③ 头端生成转发面策略并引流。BGP 扩展包含新 SAFI、隧道类型与 TLV、用于标识头节点的 Route-Target 扩展团体及用于引流的 Color 扩展团体。相比 PCEP（跨厂家模型不统一）与 NETCONF/YANG（配置下发性能最差），**BGP 扩展是推荐方式**。

#### 7.3 引流方式

- **基于 Color 引流**：路由策略给 BGP 路由打 Color 扩展团体，头端按目的地址与路由下一跳匹配 `<color, endpoint>` 迭代到对应 SRv6 Policy；
- **基于 DSCP 引流**：去往同一目的的不同业务（HTTP/FTP）先按 Endpoint 匹配 Policy Group，再按报文 DSCP 查映射策略迭代到不同 Policy，实现更精细的业务区分。

---
### 8. 跨域、路径粘连与典型用例

**跨域 SID 传递**：AS 内通过扩展 IGP 获取 SID，跨域需借助 BGP 传递 SID，即 **BGP EPE（Egress Peer Engineering）**，并配合 IS-IS 与 BGP 双向引入，由 BGP 路由携带 SRv6 相关路由与 End.X SID。

**路径粘连**：SRH 栈深有限，大型网络需在粘连节点（通常为 ABR/ASBR）使用 **Binding SID** 代表一段 SRv6 Policy 路径；粘连节点处理 BSID 并压入后续 SRH。两种封装模式：**Insert 模式**在原始 IPv6 头后插入 SRH，**Encaps 模式**在原始 IPv6 头前封装外层 IPv6 头与 SRH。

| 典型用例 | 机制 |
|---|---|
| VPN 快速发放 | 仅在业务两端使能 SRv6，中间节点零改造，业务开通月级→天级 |
| 灵活路径编程 | 控制器基于 TWAMP/IFIT 感知拥塞与低时延路径，编排 Segment List 保障 SLA |
| 网络切片 | SRv6 SID 标识节点、Slice ID 逐跳传递标识分片，支持 K 级分片且无需为每个分片独立运行 IGP |
| 应用感知网络（APN6） | 边缘设备识别应用 ID 并经 IPv6 扩展头传递，PE 按应用 ID 差异化编排路径 |

---
### 9. 高可靠性体系

| 层次 | 技术 | 说明 |
|---|---|---|
| 隧道检测 | SBFD / BFD | 毫秒级检测 SRv6 Policy 连通性，触发保护切换 |
| 端到端保护 | SRv6 Policy HSB | 配置两个不同 Preference 的候选路径，主路径 SBFD 故障切至备路径；适用于部分中间设备不支持 SRv6 而无法做本地保护的场景 |
| 负载分担 | SRv6 Policy ECMP | 同一候选路径下配置多个 Segment List，流量分担且单向失效仍可由另一路径承载 |
| 逃生路径 | SRv6 BE 逃生 | 主备 Policy 全失效时，VPN 业务回落到 SRv6 BE（如 `segment-routing ipv6 traffic-engineer best-effort`） |
| 尾节点保护 | VPN FRR | 源端 PE 预置主备 PE 私网路由并下发 FIB，结合 BFD 快速探测远端 PE 故障；Anycast FRR 通过双归 PE 部署相同 Locator 与 VPN SID 实现，但需静态指定 VPN SID 且受 IGP 优选限制 |
| 接入保护 | Mixed FRR | CE 双归 PE 时，主下一跳为接入接口、备路径为 SRv6 隧道，PE-CE 链路故障时切至备份 PE |
| 瞬态防护 | 防微环 | 故障恢复回切时，已完成收敛的节点封装新 SRH 显式约束路径，避免与未收敛节点形成环路 |

---
### 10. Locator 规划原则

Locator 在 IPv6 主机地址字段内分配，建议按层次化与预留原则规划：固定前缀 + 子网/站点 ID + 节点 ID + Function（含动/静位、End/End.X/End.DT 类型编码）+ Args。建议 End、End.X 及 OAM SID 静态分配，VPN 数量多或变化频繁时的 End.DT 等业务 SID 动态分配。IGP 优先 IS-IS（规模更大、原生 TLV 扩展、IPv6 无需另部署 OSPFv3、SRv6 标准化更成熟）。

---

### 11. 分层排障

| 现象 | 排查方向 |
|---|---|
| Locator 路由不可达 | IGP 未使能 SRv6 或未发布 Locator；IS-IS 未启用 Wide Metric；IPv6 路由聚合/过滤阻断了 Locator 网段 |
| SID 转发失败 | My Local SID 表未生成；Function Opcode 与静态/动态段规划冲突；End.X 指定的出接口或下一跳错误 |
| SRv6 BE 不通 | VPN 路由未携带正确 End.DT4/DT6 SID；IPv6 DA 非本地 SID 时中转节点按普通 IPv6 查表不可达 |
| SRv6 Policy 不生效 | 控制器 BGP-LS 信息不全；Color 未正确下发或 Endpoint 不匹配；BGP IPv6 SR Policy 路由未优选；SRH 栈深超限需路径粘连 |
| 跨AS 不通 | 未部署 BGP EPE 传递 SID，或未配置 IS-IS 与 BGP 双向引入 |
| 保护切换失败 | SBFD 未绑定；尾节点 PE 故障需 VPN FRR/Anycast FRR，HSB 无法覆盖；接入链路故障需 Mixed FRR |
