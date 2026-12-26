---
title: MPLS
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, MPLS, LDP, IPv6]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/mpls.md"
---

### 1. 协议定位与演进背景

#### 1.1 出现动因

传统 IP 转发依赖每一跳对目的地址做最长前缀匹配，在路由表规模迅速膨胀的年代，查表性能成为瓶颈。MPLS（Multiprotocol Label Switching，多协议标签交换）在二层与三层之间插入一个短而定长的标签头部，让中间节点只需依据标签做精确匹配与交换，不需重复进行复杂的 IP 路由查找。所谓「多协议」，是指其标签转发机制可服务于 IPv4、IPv6、IPX、CLNP 等多种网络层协议，并位于数据链路层与网络层之间。

虽然硬件转发性能后来大幅提升，MPLS 在快速查表上的原始优势已不再突出，但它为无连接的 IP 网络引入了面向连接的控制平面，从而支持显式路径、流量工程与 VPN 隔离，在运营商骨干与企业广域承载网中长期占据核心地位。

#### 1.2 核心思想

MPLS 把「路由决策」与「数据转发」分离：控制平面利用 IP 路由协议与标签分发协议预先建立好标签交换路径（LSP），转发平面沿 LSP 按标签执行简单操作。这种「一次分类、沿途标签交换」的模型，使网络能够在不改动客户 IP 地址规划的前提下承载隔离的私网业务，也成为后来 MPLS VPN、MPLS TE 与 SR-MPLS 的基础。

---
### 2. 体系结构与核心术语

#### 2.1 设备角色与域

| 术语 | 含义 |
|---|---|
| MPLS Domain | 一系列连续运行 MPLS 的设备构成的区域 |
| LSR（Label Switching Router） | 支持 MPLS 转发的路由器或交换机 |
| LER（Label Edge Router） | 位于 MPLS 域边缘、连接其他网络的 LSR |
| Core LSR | MPLS 域内部的 LSR |
| Ingress / Transit / Egress LSR | 按对报文的处理分工：入站压标签、中转交换标签、出站弹标签 |

#### 2.2 FEC 与 LSP

- **FEC（Forwarding Equivalence Class，转发等价类）**：一组在转发过程中被网络节点以相同方式处理的数据流集合。最常见划分依据是目的 IP 地址匹配同一条 IP 路由，也可基于 DSCP 等特征。同一 FEC 的报文在入站被归入同一条 LSP，**标签通常与 FEC 一一对应**；
- **LSP（Label Switched Path，标签交换路径）**：某 FEC 的报文穿越 MPLS 域所经过的路径，由入站、若干中转与出站 LSR 有序组成。LSP 是**单向**的，双向通信需建立两条方向相反的 LSP；必须在数据转发前建立完成。同一 FEC 从不同 Ingress 进入时对应不同 LSP。

#### 2.3 上游与下游

上、下游按**数据转发方向**定义：标签报文从上游发出、被下游接收处理。对于去往某目的网段的 LSP，离目的地更近、负责为该 FEC 分配并通告标签的一方是下游。标签绑定的决定权在下游，上游使用的出站标签必须等于下游通告的入站标签，这是 LSP 拼接一致性的基本原则。

#### 2.4 控制平面与转发平面

| 平面 | 核心表项 | 生成来源 | 职责 |
|---|---|---|---|
| 控制平面 | **RIB**（路由信息表） | IGP、静态、直连 | 选择最佳 IP 路由 |
| | **LIB**（标签信息表） | LDP、RSVP-TE、MP-BGP 或静态 | 管理 FEC 与标签的绑定关系 |
| 转发平面 | **FIB**（转发信息表） | 由 RIB 衍生 | 指导普通 IP 报文转发 |
| | **LFIB**（标签转发信息表） | 由 LIB 与路由/隧道信息生成 | 指导 MPLS 标签报文转发 |

两平面通过 **Tunnel ID** 关联：系统给每条隧道分配 32 位本地有效的 Tunnel ID，FIB、ILM、NHLFE 表项借它串联，使上层应用（如 VPN、路由管理）获得统一隧道接口。

---
### 3. 标签格式与标签栈

#### 3.1 MPLS 标签头部（32 bit）

MPLS 头部插入在二层帧头与 IP 头部之间，封装 MPLS 时以太网 Type 字段为 `0x8847`，PPP 的 Protocol 字段为 `0x8281`。

| 字段 | 长度 | 作用 |
|---|---|---|
| Label | 20 bit | 标签值，标识 FEC，仅具本地意义 |
| EXP / TC | 3 bit | 早期称实验字段，RFC 5462 重定义为 Traffic Class，主要用于 CoS/QoS |
| S（Bottom of Stack） | 1 bit | 栈底标志：1 表示本标签为最后一层，0 表示后面还有标签 |
| TTL | 8 bit | 防止标签报文环路无限转发，语义同 IP TTL |

#### 3.2 标签空间划分

| 标签值范围 | 用途 |
|---|---|
| 0～15 | 特殊标签，如 0 = IPv4 显式空标签，3 = 隐式空标签 |
| 16～1023 | 静态 LSP、静态 CR-LSP 的共享标签空间 |
| 1024～1048575 | LDP、RSVP-TE、MP-BGP 等动态信令协议使用，各协议空间独立连续 |

标签只在相邻 LSR 之间有意义，因此每台设备都可使用完整的标签空间，不同设备为同一 FEC 分配的标签值可以相同也可以不同。

#### 3.3 标签栈

MPLS 支持嵌套多层标签，形成**标签栈**。靠近二层头部的为栈顶（S=0），靠近 IP 头部的为栈底（S=1）。在 BGP/MPLS IP VPN 中，内层（栈底）标签区分私网 VPN，外层（栈顶）标签承载公网隧道，P 设备只处理外层标签，PE 负责内层标签。

---
### 4. 标签操作与完整转发流程

#### 4.1 三种标签操作

| 操作 | 发生位置 | 含义 |
|---|---|---|
| **Push** | Ingress LSR（或需嵌套隧道的中间节点） | 在二层与 IP 之间插入新标签，或在新标签栈顶再压一层 |
| **Swap** | Transit LSR | 按标签转发表用下游分配的标签替换栈顶标签 |
| **Pop** | Egress 或倒数第二跳 | 剥离栈顶标签；若 S=1 则按内层 IP 转发，若 S=0 则继续按下一层标签处理 |

#### 4.2 三类关键转发表项

- **FTN（FEC-to-NHLFE）**：仅存在于 Ingress，把 FEC 映射到 NHLFE，供进入 MPLS 域的 IP 报文使用；
- **NHLFE（Next Hop Label Forwarding Entry）**：存在于 Ingress 与 Transit，记录 Tunnel ID、出接口、下一跳、出标签及标签操作；
- **ILM（Incoming Label Map）**：存在于 Transit 与 Egress，按入标签映射到 Tunnel ID 与转发动作。

#### 4.3 逐跳转发流程

1. **Ingress**：查 FIB 表，若目的对应的 Tunnel ID 为 `0x0` 则按普通 IP 转发；若非 0，则通过 Tunnel ID 关联 FTN/NHLFE，执行 Push 压入出站标签并发出；
2. **Transit**：按报文栈顶标签查 ILM 得到 Tunnel ID，再关联 NHLFE，执行 Swap 替换栈顶标签并转发；
3. **Egress**：按入标签查 ILM 得到操作为 Pop，剥离标签后根据下一层头部（S=1 时为 IP 头）继续转发。

**LSP 建立原则**：FEC 对应路由必须存在于 LSR 的 IP 路由表中，否则标签转发表项不生效；上游出标签必须等于下游入标签，逐跳拼接形成完整 LSP。由于标签转发表决定了转发动作，建立标签转发表的过程本质上就是建立 LSP。

---
### 5. LSP 的建立方式

| 方式 | 建立机制 | 特点与适用 |
|---|---|---|
| 静态 LSP | 手工为各节点指定入/出标签，前一节点出标签 = 下一节点入标签 | 不交互控制报文、资源消耗小，但无法随拓扑变化调整，仅适合简单稳定小型网络；各节点无法感知整条 LSP，属于本地概念 |
| 动态 LSP | 由标签分发协议自动分配标签并建立 | 可随拓扑变化动态调整；主要信令包括 **LDP**（标签分发协议，最常用）、**RSVP-TE**（支持带宽预留、链路颜色、显式路径的约束路由）、**MP-BGP**（为 VPN 私网路由与跨域标签路由分配标签） |

---
### 6. LDP 协议基础

#### 6.1 定位与基本术语

LDP（Label Distribution Protocol）是 MPLS 的控制协议，负责 FEC 分类、标签分配以及 LSP 的建立与维护。其工作分为两步：LSR 之间建立 LDP 会话；在会话上交换 FEC 与标签的绑定信息。

- **LDP 邻接体（Adjacency）**：两台 LSR 交互 Hello 之后形成；
- **LDP 会话（Session）**：在邻接体基础上通过 TCP 建立，双方成为 LDP 对等体。直连设备间为**本地 LDP 会话**，非直连设备间可通过扩展发现建立**远程 LDP 会话**；
- **LDP ID**：48 bit，由 32 bit LSR ID + 16 bit 标签空间标识构成，写作 `LSR ID:Label Space ID`（如 `2.2.2.2:0`）；标识为 0 表示基于设备/平台的标签空间，非 0 表示基于接口的标签空间。华为设备采用基于平台的标签空间。

#### 6.2 消息类型与承载

| 消息类别 | 代表消息 | 传输层 | 功能 |
|---|---|---|---|
| Discovery（发现） | Hello | UDP 646 | 宣告本 LSR 存在、发现邻居，携带传输地址 |
| Session（会话） | Initialization、Keepalive | TCP 646 | 建立、维护、终止 LDP 会话 |
| Advertisement（通告） | Label Mapping、Label Request、Label Withdraw、Label Release | TCP 646 | 生成、变更与删除 FEC-标签绑定 |
| Notification（通知） | Notification | TCP 646 | 报告告警与错误 |

LDP 通用头部长 10 字节，含 Version（当前为 1）、PDU Length 与 LDP Identifier（6 字节，即 LDP ID）。消息头中的 U 位决定对未知消息的处理：U=0 时向发送方回送通知，U=1 时忽略。

---
### 7. LDP 会话建立与状态机

#### 7.1 发现与传输地址

直连邻居通过 UDP 向 `224.0.0.2:646` 发送 Hello，报文中携带各自的**传输地址**（通常是 LSR ID/Loopback 地址）。双方必须拥有到对端传输地址的 IP 路由，才能基于该地址完成 TCP 三次握手。传输地址大的一方成为会话主动方。

#### 7.2 五个会话状态

| 状态 | 行为与迁移 |
|---|---|
| Non-Existent | 初始状态，互发 Hello 并选举主动方；TCP 建立成功后转 Initialized |
| Initialized | 主动方发送 Initialization 转 OpenSent；被动方等待对方 Initialization，接受后回送 Initialization + Keepalive 转 OpenRec |
| OpenSent | 主动方等待被动方的 Initialization；接受参数后发送 Keepalive 转 Operational |
| OpenRec | 等待对方 Keepalive；收到后转 Operational |
| Operational | 会话建立成功，可交换标签映射等通告消息 |

Initialization 协商的参数包括 LDP 版本、标签分发方式、Keepalive 保持定时器、最大 PDU 长度与标签空间。任何状态收到致命错误或 Keepalive 超时均回退 Non-Existent。可用 LDP 对等体信息 查看 PeerID、TransportAddress 与会话角色（Active/Passive），LDP 会话信息 查看 Status（Operational 为正常）、LAM（标签发布模式）等。

---
### 8. LDP 标签发布与管理机制

LDP 通过三个维度决定标签如何分配与保存。**华为设备缺省组合为：DU + Ordered + Liberal**。

#### 8.1 标签发布方式（Advertisement Mode）

| 模式 | 含义 | 特点 |
|---|---|---|
| **DU（Downstream Unsolicited，下游自主，缺省）** | 下游无需上游请求即可主动为 FEC 分配并向上游通告标签映射 | 收敛快，LDP 缺省向所有对等体分发 |
| **DoD（Downstream on Demand，下游按需）** | 只有收到上游 Label Request 后下游才分配并通告 | 标签用量少，常与 Conservative 保持方式配合用于标签资源受限场景 |

#### 8.2 标签分配控制方式（Distribution Control Mode）

| 模式 | 含义 |
|---|---|
| **Ordered（有序，缺省）** | LSR 只有已经获得该 FEC 下一跳的标签映射，或自己就是 Egress 节点时，才向上游发布标签；LSP 从出口逐跳向入口建立，避免上游提前使用无效标签 |
| **Independent（独立）** | LSR 可自主为 FEC 分配并通告标签，无需等待下游标签；建立更快但可能形成局部黑洞 |

#### 8.3 标签保持方式（Retention Mode）

| 模式 | 含义 | 权衡 |
|---|---|---|
| **Liberal（自由，缺省）** | 无论邻居是否为去往该 FEC 的下一跳，都保留其标签映射 | 路由切换时可直接启用备用邻居标签、快速重建 LSP，代价是占用更多标签与内存 |
| **Conservative（保守）** | 只保留来自 IP 路由表下一跳邻居的标签映射，丢弃其余 | 节省标签资源，但下一跳变化时需重新请求与收敛，速度较慢 |

#### 8.4 标签分发触发与工作过程

缺省情况下，华为设备仅根据 **32 位主机路由**触发 LDP 建立 LSP，可通过 按策略决定哪些路由触发 LSP 建立（全部、主机路由、指定前缀或不触发） 调整；配置 `all` 会使 LSP 数量庞大、标签资源消耗与收敛变慢，一般不推荐。BGP 路由也可触发 LDP LSP（如 BGP 路由触发 LDP 的场景），但需另行配置。

完整工作逻辑可概括为：IGP 先建立路由表与 FIB → LDP 按策略为路由前缀分配标签 → 经会话把标签映射通告给邻居 → 设备把本地标签与邻居通告的标签关联出接口、下一跳形成标签转发表 → 转发标签报文时，**出站标签总取自路由表中到达该目的网络的下一跳（下游）邻居所通告的值**。

---
### 9. PHP 与空标签机制

#### 9.1 次末跳弹出（PHP）

若 Egress 节点仍需先查标签表再查 IP 表，会做两次查找。PHP（Penultimate Hop Popping）让 Egress 为本地直连 FEC 分配特殊标签 **3（隐式空标签，Implicit NULL）** 并通告给倒数第二跳；倒数第二跳发现出标签为 3 时直接弹出栈顶标签，把报文交给 Egress，使 Egress 只需一次 IP 查表即可转发。

#### 9.2 隐式空、显式空与 QoS

PHP 弹出标签的同时会连带丢失标签中的 EXP/TC 优先级字段，在部署 MPLS QoS 时会影响服务质量。为此可在 MPLS 视图下用 `label advertise` 选择：

| 参数 | 分配给倒数第二跳的标签 | 效果 |
|---|---|---|
| `implicit-null`（缺省） | 3（隐式空） | 倒数第二跳弹出标签，Egress 直接 IP 转发；但丢失 QoS 信息 |
| `explicit-null` | 0（显式空） | 倒数第二跳不弹出标签，以标签 0 转发，保留 EXP/TC；Egress 收到后直接弹出标签，无需查 ILM |
| `non-null` | 正常标签（≥16） | Egress 按普通标签报文处理，需查 ILM 后再弹出 |

---
### 10. MPLS VPN 总体架构

#### 10.1 定义与角色

BGP/MPLS IP VPN（简称 MPLS VPN）由运营商搭建，**用 BGP 在骨干网发布 VPN 路由、用 MPLS 在骨干网转发 VPN 报文**，属于典型的 L3VPN。

| 角色 | 职责 |
|---|---|
| **CE（Customer Edge）** | 用户网络边缘设备，与运营商直连；通常不感知 VPN、不需要支持 MPLS |
| **PE（Provider Edge）** | 运营商边缘路由器，与 CE 直连；**VPN 的所有处理都发生在 PE 上**，对性能要求最高 |
| **P（Provider）** | 运营商骨干路由器，不直连 CE；只具备基本 MPLS 转发能力，**不维护任何 VPN 路由** |
| **站点（Site）** | 相互之间具备 IP 连通性且无需经运营商网络的一组 IP 系统，按拓扑而非地理位置划分 |

#### 10.2 技术组合与价值

MPLS VPN 并非单一协议，而是多种技术的协同：**VRF** 负责在 PE 上隔离不同用户的路由表；**RD/RT** 负责在 PE 间区分与分发私网路由；**MP-BGP** 负责在 PE 之间传递 VPNv4 路由与私网标签；**LDP**（或 SR-MPLS）负责构建 PE 之间的公网隧道；**静态/IGP/BGP** 负责 PE 与 CE 之间的路由交换。

对客户而言，无需部署和维护 VPN，且专网具备一定安全性；对运营商而言，支持重叠地址空间、组网灵活、扩展性好，并可结合 MPLS TE 调配资源。

#### 10.3 典型组网模型

| 模型 | 访问关系 |
|---|---|
| **Intranet** | 同一 VPN 内站点全互通，不同 VPN 隔离，最常见 |
| **Extranet** | 一个 VPN 的部分站点资源开放给其他 VPN 访问，通过 RT 交叉控制 |
| **Hub&Spoke** | Spoke 站点互通必须经 Hub 站点集中管控；Hub-PE 通常使用两个 VPN 实例（VPN_in 接收 Spoke、VPN_out 发布给 Spoke）并配合不同 RT |

---
### 11. VRF、RD、RT 与地址隔离

#### 11.1 VRF：本地隔离

VRF（Virtual Routing and Forwarding，VPN 实例）在 PE 上为每个 VPN 维护独立的路由转发表，使不同客户即使使用完全相同的私网地址段（如 `192.168.1.0/24`）也不会冲突。接口通过 接口绑定 VPN 实例 绑定到指定实例。但 VRF 只是**本地概念**，无法随路由传递到远端 PE。

#### 11.2 RD 与 VPNv4 地址

RD（Route Distinguisher，路由标识符）长 8 字节，常见格式为 `AS号:自定义编号`（如 `100:1`）或 `IPv4地址:自定义编号`（如 `172.1.1.1:1`），需全局唯一。PE 把 CE 学来的 IPv4 前缀加上 RD，构成 12 字节的 **VPN-IPv4（VPNv4）地址**，从而在 MP-BGP 中唯一区分不同客户的重叠地址。RD 只用于区分路由，不决定路由导入哪个 VPN 实例。

#### 11.3 RT：控制路由的发布与接收

RT（Route Target，又称 VPN Target）是 BGP 扩展团体属性，格式与 RD 一致，分两类：

- **Export Target（ERT）**：PE 把本地站点路由转为 VPNv4 发布时附带的标记；
- **Import Target（IRT）**：对端 PE 收到 VPNv4 路由后，用其 ERT 与本地各 VPN 实例的 IRT 匹配，匹配成功才把路由导入该实例。

通过 ERT/IRT 的组合可灵活实现 Intranet、Extranet 与 Hub&Spoke。路由导入后 PE 剥除 RD，还原为 IPv4 路由通告给 CE。

#### 11.4 私网路由交叉与隧道迭代

PE 收到 VPNv4 路由后，先按 RT 与本地 VPN 实例做**私网路由交叉**（此步不做优选、也不检查公网隧道是否存在）；随后进行**隧道迭代**，即检查该私网路由的下一跳（通常为对端 PE 的 Loopback/更新源）是否存在可用的公网 LSP，只有迭代成功的路由才能用于指导转发。

---
### 12. MPLS VPN 控制平面路由交互

以 CE1 → PE1 → PE2 → CE2 为例，完整路由发布过程包含六个环节：

1. **CE1 → PE1**：通过静态路由、OSPF、IS-IS 或 EBGP 交换标准 IPv4 路由，PE1 将其存入对应 VPN 实例路由表；
2. **IPv4 → VPNv4**：PE1 把该 IPv4 前缀加上本实例 RD 构成 VPNv4 路由，并附带 ERT 与 MP-BGP 分配的私网标签；
3. **PE1 → PE2**：通过 MP-IBGP（通常基于双方 32 位 Loopback 建立邻居）的 Update 报文携带 `MP_REACH_NLRI`（含 VPNv4 前缀、下一跳与标签）及 RT 扩展团体属性传递；
4. **PE2 路由交叉**：按 RT 将 VPNv4 路由导入对应 VPN 实例；
5. **隧道迭代**：确认到 PE1 下一跳有公网 LSP；
6. **PE2 → CE2**：剥除 RD 还原为 IPv4 路由，通过 PE-CE 协议通告给 CE2。

**私网标签分配方式**有两种：

- **基于路由分配**（one label per route）：每条 VPN 路由分配一个标签，隔离精细但 ILM 表项多，对设备容量要求高；
- **基于 VPN 实例分配**：整个实例共享一个标签，节约标签与表项资源，华为设备常采用该方式（为去往对端 PE 的路由分配实例标签）。

---
### 13. MPLS VPN 数据平面双层标签转发

VPN 报文在公网中携带两层标签：**内层（私网）标签**由 MP-BGP 为 VPN 路由分配，供对端 PE 判定数据所属 VPN；**外层（公网）标签**由 LDP（或 SR-MPLS）为到对端 PE 的隧道分配，供 P 设备沿公网 LSP 转发。P 设备既无 VPN 路由，也只看外层标签。

转发步骤（以 Site2 访问 Site1 的 `192.168.1.0/24` 为例）：

1. CE3 发出普通 IPv4 报文；
2. PE2 根据入接口确定 VPN 实例，查该实例转发表匹配目的前缀，压入内层私网标签 I-L；
3. 按私网路由下一跳迭代到 Tunnel ID，再压入外层公网标签 O-L1，发往 P；
4. P 设备仅交换外层标签（O-L1 → O-L2），内层标签保持不变，直至到达 PE1；
5. PE1 剥离外层标签，按内层标签定位对应 VPN 实例与出接口，剥离内层标签后以纯 IPv4 报文发给 CE1；
6. CE1 按常规 IP 转发处理。

这一「控制面 MP-BGP 传路由与私网标签、LDP 建公网隧道；数据面双层标签」的分工，是 MPLS VPN 的核心范式。

---
### 14. PE-CE 对接与 OSPF 扩展

#### 14.1 PE-CE 协议选择

PE 与 CE 之间可运行静态路由、OSPF、IS-IS 或 BGP，交互的都是标准 IPv4 路由。

- **EBGP 对接**：PE 上进入 VPN 实例 IPv4 地址族 把 CE 设为私网对等体；CE 侧为普通 BGP 配置，无需支持 VRF。若两个站点 CE 使用相同 AS 号，EBGP 会因 AS_Path 重复丢弃路由，可在 PE 上配置 AS 号替换 用本地 AS 替换站点 AS；但 CE 多归属时该操作可能引发环路，需配合 **SoO（Site of Origin）** 属性防护；
- **OSPF 对接**：PE 上必须创建与 VPN 实例绑定的 OSPF 进程，并在 OSPF 与 BGP 之间双向引入路由。

#### 14.2 OSPF VPN 扩展与防环

把 OSPF 引入 BGP 再在远端 PE 回引入 OSPF，会产生特殊环路与选路问题，OSPF 为此做了多项 VPN 扩展：

| 扩展 | 作用 |
|---|---|
| **Domain ID** | 标识 OSPF 域，区分引入的 VPN 路由是否来自同一 OSPF 域，用于路由类型判断 |
| **DN（Down）位** | 置于 Type 3 LSA 中，PE 收到 DN 位置位的 LSA 时不用于路由计算，防止 3 类 LSA 引发的环路 |
| **VPN Route Tag** | PE 由 BGP 私网路由生成 Type 5/7 LSA 时携带，基于 BGP AS 号计算（可 `route-tag` 手工设定）；PE 发现 LSA 中标记与本地一致则忽略，防止外部路由环路 |
| **BGP 扩展团体 Route Type** | 携带原 OSPF 路由的区域号与类型（1/2 区域内、3 区域间、5 外部、7 NSSA），便于对端 PE 还原正确的 LSA 类型 |
| **sham link** | 当同一站点通过两条路径（含骨干）与 PE 相连时，用于让 OSPF 正确选择域内路由而非经 BGP 的域间路径 |

典型环路成因：缺省 OSPF 路由优先级高于 IBGP，PE3 可能优选经 CE2 学来的 OSPF 路由并再发布给 PE1，导致路由回环与反复震荡。DN 位、VPN Route Tag 与 Domain ID 共同切断这类环路。

#### 14.3 Hub&Spoke 的路由震荡隐患

在 Hub&Spoke 中若 Hub-PE 经 IGP 把路由注入 VPN_out 再发布给 Spoke-PE，由于 IGP 路由不携带 AS_Path，Spoke-PE 可能认为从 Hub 回来的路由优于从 Spoke-CE 直连学到的路由，引发撤销与重新发布的持续震荡。工程上通常通过 PE-CE 协议组合选择（如全 EBGP 或合理 RT 规划）规避。

---
### 15. 跨域 MPLS L3VPN：Option A/B/C

#### 15.1 跨域问题的本质

不同 AS 之间缺省不运行 LDP，无法建立跨越 AS 的外层公网隧道；PE 之间也没有共同 IGP，无法直接建立 MP-IBGP 邻居传递 VPNv4 路由。RFC 2547 给出三种解决思路，对应三种跨域方案。

#### 15.2 方案对比

| 维度 | Option A（VRF-to-VRF） | Option B（MP-EBGP 标签 VPNv4） | Option C（多跳 MP-EBGP） |
|---|---|---|---|
| 路由交换位置 | ASBR 之间交换 **IPv4** 路由，双方把对方视作 CE | ASBR 之间经 **MP-EBGP** 交换带标签的 **VPNv4** 路由 | **PE 之间（或 RR 之间）**经多跳 MP-EBGP 直接交换 VPNv4 路由 |
| ASBR 角色 | 同时是 PE，为每个 VPN 创建实例与专用接口（可为子接口） | 维护并扩散 VPNv4 路由，不维护每 VPN 实例与接口 | 不维护也不通告 VPNv4 路由，只发布带标签的 PE/Loopback 路由 |
| 数据面标签 | ASBR 间为纯 IP 转发；两侧各自两层标签 | ASBR 间只带一层私网标签，域内两层 | 可形成端到端 BGP LSP；方案一常用三层标签（VPN + BGP + LDP），方案二可减为两层 |
| RR 支持 | 不涉及 | 建议部署独立 RR，PE 与 ASBR 只与 RR 建 MP-BGP，RR 只反射路由不转发数据 | 本端 PE 与本端 RR 建 VPNv4 邻居、两端 RR 互联，RR 不转发数据 |
| 优点 | 配置最简单，ASBR 不需运行 MPLS | 不受互连链路数限制，流量经 ASBR 可控性较好 | ASBR 负担小，适合跨越多个 AS 的大型骨干 |
| 缺点 | 可扩展性差，每 VPN 需接口，ASBR VPNv4 路由量大，中间域受影响大 | VPN 路由集中在 ASBR，易成瓶颈，通常要求 ASBR 专职控制面 | 需维护端到端 BGP LSP，管理与排障复杂度高 |

**选型建议**：跨域 VPN 数量很少时优先考虑 Option A；中大型跨域且流量需经 ASBR 集中管控时选 Option B；跨越多个 AS、追求骨干可扩展性时选 Option C。HCIE 广域承载网材料中亦指出，Option A 适合小型跨域，Option B 适合中大型，Option C 适合多 AS 端到端场景。

---
### 16. MPLS TE 与向 SR-MPLS 演进

#### 16.1 MPLS TE

MPLS TE（Traffic Engineering，流量工程）基于带约束条件的 LSP 隧道把流量引导至指定路径，在不升级硬件的前提下调配网络资源，提供带宽与 QoS 保障。传统 LDP 仅依据 IGP 最短路径建立 LSP，无法指定显式路径与预留带宽；RSVP-TE 虽能支持带宽预留、链路颜色与显式路径，但协议复杂、状态维护开销大。

#### 16.2 SR-MPLS 的兴起

Segment Routing（SR）把路径编码为有序的段标识（SID）列表，由源节点直接压入标签栈指导转发，中间节点无需维护逐条 LSP 状态。基于 MPLS 转发的称为 **SR-MPLS**，基于 IPv6 的称为 SRv6。

| 形态 | 说明 |
|---|---|
| SR-MPLS BE | 由 IGP/OSPF/IS-IS 扩展分发 Prefix SID，按最短路径转发，行为类似 LDP LSP，部署简单 |
| SR-MPLS TE | 通过头节点算路或控制器算路建立显式路径隧道，支持严格路径（Adjacency SID）与松散路径 |
| SR-MPLS Policy | 由控制器经 BGP SR Policy（SAFI 73）下发 SID 组合，以 `{头节点, 尾节点, Color}` 标识，业务 BGP 路由携带 Color 扩展团体属性迭代到对应隧道 |

在控制器架构中，**BGP-LS** 负责把 IGP 拓扑、带宽、时延与 SR 信息上送控制器；**BGP SR Policy** 负责下发路径。相比 PCEP（模型不统一、交互复杂）与 NETCONF/YANG（配置下发性能较差），BGP 扩展方案互通性更好，成为大型企业 SR-MPLS 承载网的推荐路径。L3VPN over SR-MPLS BE/TE/Policy 的数据转发与基于 LDP 的 BGP/MPLS IP VPN 类似，只是公网隧道由 SR-MPLS 提供。

---
### 17. 分层排障与典型故障

遵循「IGP 可达 → MPLS/LDP 会话 → LSP 建立 → VPN 路由交叉与迭代 → 数据转发」的顺序排查。

| 现象 | 排查方向 |
|---|---|
| LDP 会话无法建立 | 未配置 LSR ID、接口未使能 MPLS/LDP、到对端传输地址无路由、Transport Address 不可达、认证或 Hello 参数不匹配 |
| LDP 会话 Operational 但无 LSP | LSP 触发策略 策略未覆盖该前缀、路由非下一跳通告、Ordered 模式下下游未分配标签、LIB 中无有效绑定 |
| 路由表有私网路由但不可达 | **隧道迭代失败**（到对端 PE 的公网 LSP 缺失）、RT 导入/导出不匹配、RD 冲突、内层标签未分配 |
| 同一 VPN 不同站点无法互通 | PE-CE 协议配置错误、RT 交叉关系错误、PE 间 MP-IBGP 未建立、跨域方案参数不一致 |
| 重叠地址客户路由串扰 | VRF 绑定错误、RD 不唯一、RT 规划交叉过宽 |
| PE-CE 运行 EBGP 学不到路由 | 两端 CE 站点 AS 号相同导致 AS_Path 防环丢弃，需 AS 号替换；多归属时配合 SoO |
| PE-CE 运行 OSPF 出现路由震荡 | 检查 Domain ID、DN 位、VPN Route Tag 是否生效，以及 Hub&Spoke 中 IGP 引入导致的 AS_Path 为空问题 |
| MPLS QoS 优先级丢失 | 缺省 PHP 弹出标签丢失 EXP/TC，改为 显式空标签发布 |
| 跨域流量中断 | Option A 为每个 VPN 的接口/VRF 未对应；Option B 的 ASBR 未重分发标签 VPNv4；Option C 的端到端 BGP LSP 未建立或 RR 反射异常 |

辅助命令包括 LDP 会话信息、LDP 对等体信息、LSP 转发表、VPNv4 路由详情、相关状态与统计信息 与 相关状态与统计信息。
