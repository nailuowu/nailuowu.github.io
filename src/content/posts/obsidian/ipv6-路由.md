---
title: IPv6-路由
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, IPv6, 拓扑]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/ipv6-路由.md"
---

### 1. IPv6 路由体系总览

IPv6 网络的可达性同样由**静态路由**与**动态路由协议**共同提供，但地址格式、链路语义与协议扩展机制与 IPv4 存在实质差异。IPv6 静态路由的语法与 IPv4 类似，只是目的与下一跳采用 IPv6 地址：点到点接口通常只指定出接口，广播型接口应指定下一跳；相同优先级的多条路由形成负载分担，不同优先级形成主备；华为设备 IPv6 静态路由缺省优先级为 60，可用 `permanent` 永久发布、继承迭代开销 继承迭代开销。

动态路由方面，IETF 采取「重构 + 扩展」两条路径：

| 协议 | 演进方式 | 与 IPv4 版本的关系 |
|---|---|---|
| OSPFv3 | 重新设计协议，与网络层协议解耦 | 与 OSPFv2 **不兼容**，是独立的新版本 |
| IS-IS for IPv6 | 在集成 IS-IS 上新增 NLPID 与 TLV | **不是新协议**，原有 IS-IS 设备可通过扩展互通 |
| BGP4+ | 在 MP-BGP 架构上增加 IPv6 地址族 | **不是新协议**，BGP4 与 BGP4+ 可互通 |

此外，组播路由方面 PIM 本身与协议无关，只需基于 IPv6 邻居发现与 MLD 工作；静态与动态路由最终都体现为 IPv6 路由表项，其下一跳在多路访问链路上通常为对端的**链路本地地址（FE80::/10）**，必须与出接口结合才能唯一确定邻居。

---
### 2. OSPFv3：设计目标与继承关系

#### 2.1 继承的部分

OSPFv3 保留了 OSPFv2 的核心机制：区域划分与 IR/BR/ABR/ASBR 角色、基于 Cost 的度量、Broadcast/NBMA/P2P/P2MP 四种网络类型、Hello/DD/LSR/LSU/LSAck 五种报文、邻居状态机与邻接建立、DR/BDR 选举、LSA 泛洪与两阶段 SPF 计算，以及特殊区域、虚连接与多进程支持。

#### 2.2 重构的关键点

| 维度 | OSPFv2 | OSPFv3 |
|---|---|---|
| 运行基础 | 基于网段（子网） | **基于链路**，同一链路可承载多个 IPv6 前缀，两端接口前缀不同仍可建邻 |
| 邻居标识 | 由接口 IP 地址标识（虚连接除外） | **仅由 Router ID 标识**，必须手工配置，否则进程无法运行 |
| 协议报文源地址 | 接口 IPv4 地址 | 接口**链路本地地址**（虚连接使用全球或站点本地地址） |
| 单链路多实例 | 不支持 | 报文头新增 **Instance ID**，同一物理链路可运行多个隔离实例 |
| 地址承载 | Router/Network LSA 携带 IP 前缀 | Router/Network LSA **不含 IP 地址**，前缀由新增 LSA 发布 |
| 泛洪范围 | 由 LS Type 隐式决定 | LSA 头 **U / S2 / S1 位**显式编码 |
| 认证 | 报文头认证字段 | 去掉认证字段，由 IPSec 或认证尾部（Options 的 AT 位）实现 |

---
### 3. OSPFv3 报文与 LSA 体系

OSPFv3 仍使用 IP 协议号 89，组播地址 `FF02::5`（所有 OSPF 路由器）与 `FF02::6`（DR/BDR）。报文头包含 Version=3、Type、Packet Length、Router ID、Area ID、Checksum、保留字节与 Instance ID；Hello 报文 Options 扩展为 3 字节，其中 **AT 位**表示支持认证尾部，**V6 位**表示是否参与 IPv6 路由计算（为 0 则该路由器或链路不参与 IPv6 计算）。

LSA 头 `LS Type` 的高 3 位承载通用属性：**U 位**规定不识别该功能码的节点如何处理（0 按链路本地范围处理并泛洪，1 照常存储与泛洪）；**S2/S1 位**显式编码泛洪范围（`00` 链路本地、`01` 区域、`10` AS 范围）。

| 类型编码 | LSA 名称 | 泛洪范围 | 作用 |
|---|---|---|---|
| 0x2001 | Router-LSA | 区域 | 描述链路拓扑、开销与 W/V/E/B 角色位，不含 IP 前缀 |
| 0x2002 | Network-LSA | 区域 | 由 DR 产生，仅以相连 Router ID 描述链路状态，无网络掩码 |
| 0x2003 | Inter-Area-Prefix-LSA | 区域 | ABR 通告区域间 IPv6 前缀，含 PrefixOptions（P/MC/LA/NU 位） |
| 0x2004 | Inter-Area-Router-LSA | 区域 | ABR 描述到 ASBR 的路径，Options 描述目的路由器能力 |
| 0x2005 | AS-External-LSA | AS | ASBR 通告外部 IPv6 前缀，含 E/F/T 位与可选 FA、Tag |
| 0x2007 | NSSA-LSA | 区域 | NSSA 内 ASBR 引入的外部路由 |
| 0x0008 | Link-LSA | 链路本地 | 每台路由器为每个链路产生，携带接口链路本地地址、DR 优先级及该链路上的 IPv6 前缀列表 |
| 0x2009 | Intra-Area-Prefix-LSA | 区域 | 关联到某条 Router-LSA 或 Network-LSA，承载区域内 IPv6 前缀 |

**拓扑与编址分离**：SPF 第一阶段只用不含地址的 Router/Network LSA 构建最短路径树，第二阶段再把 Link-LSA 与 Intra-Area-Prefix-LSA 中的前缀作为叶子挂载。这样前缀重编址无需重算拓扑，链路本地地址信息也仅在本链路传播。

---
### 4. IS-IS for IPv6：协议扩展与多拓扑

IS-IS 的 TLV 结构天然支持平滑扩展，支持 IPv6 并非新协议或新版本：

- **TLV 129（支持协议）** 新增 NLPID `0x8E`（142）宣告支持 IPv6（IPv4 为 `0xCC` 即 204）；
- **TLV 232（IPv6 接口地址）** 携带接口的 128 bit IPv6 地址；
- **TLV 236（IPv6 可达性）** 描述 IPv6 前缀、32 bit 度量，以及 U 位（前缀是否从高 Level 下发）、X 位（是否从其他协议引入）、S 位（是否附带子 TLV）；
- **TLV 229（多拓扑 TLV）** 在 IIH 与 LSP 0 分片中传播接口所属拓扑，**MT ID=0** 为标准 IPv4 拓扑，**MT ID=2** 预留给 IPv6 拓扑。

#### 4.1 单拓扑的局限与多拓扑（MT）

缺省集成拓扑下，IS-IS 为 IPv4 与 IPv6 计算相同的最短路径树。若网络中存在仅支持 IPv4 的路由器或链路，双栈节点仍可能把 IPv6 报文转发给不支持 IPv6 的设备导致丢包；也不便于让两类业务走不同路径或借 IPv4 网络连通 IPv6 孤岛。多拓扑特性按链路支持的协议类型分别建立邻接、独立运行 SPF，实现逻辑拓扑隔离与独立度量规划。华为 VRP 用 使能独立 IPv6 拓扑 启用独立 IPv6 拓扑，用 `topology standard` 启用集成拓扑（缺省），并要求全网拓扑模式一致。

---
### 5. BGP4+：MP-BGP 的 IPv6 地址族

传统 BGP-4 只管理 IPv4 单播路由。MP-BGP（RFC 4760）通过**地址族（AFI/SAFI）**与新增路径属性支持多种网络层协议；对 IPv6 单播的支持称为 **BGP4+**，不改变 BGP 原有报文机制、状态机与选路原则，且 IPv4 与 IPv6 路由保存在独立路由表中，互不影响。

| 属性 | 作用与关键字段 |
|---|---|
| MP_REACH_NLRI | 发布可达路由及下一跳：AFI/SAFI（IPv6 单播为 AFI=2、SAFI=1）、下一跳长度（通常 16 字节全球单播地址）、下一跳地址、保留字节、NLRI 前缀列表 |
| MP_UNREACH_NLRI | 撤销不可达路由：AFI/SAFI 与待撤销 NLRI 前缀列表 |

BGP4+ 可用 IPv6 地址建立对等体，也可沿用 IPv4 对等体再在 `ipv6-family unicast` 地址族下通过 在地址族下激活对等体 激活 IPv6 路由发布；发布前缀使用 `network <ipv6-prefix> <prefix-len>`。与 IPv4 一样，向 IBGP 传递 EBGP 路由时须注意下一跳可达性。

---
### 6. 三协议对比与选型

| 维度 | OSPFv3 | IS-IS for IPv6 | BGP4+ |
|---|---|---|---|
| 协议性质 | 新版本，与 v2 不兼容 | 原协议扩展，可平滑互通 | MP-BGP 地址族，非新协议 |
| 运行范围 | AS 内 IGP | AS 内 IGP（Level-1/2 分层） | AS 间 EGP，亦可用于大型骨干 |
| 运行基础 | 基于链路，支持 Instance ID | 基于链路与拓扑（MT ID=0/2） | 基于 TCP 179 对等体与地址族 |
| 标识与邻居 | 仅 Router ID，LLA 为源 | NET / System ID，NLPID 142 | Router ID + 对等体 IP，MP_REACH_NLRI 携带下一跳 |
| 路由信息载体 | 8 类 LSA（Link / Intra-Area-Prefix 新增） | TLV 232 / 236，多拓扑 TLV 229 | MP_REACH_NLRI / MP_UNREACH_NLRI |
| 规模与扩展 | 区域划分 + 汇总，适合中小至大型园区 | 扩展性强、支持多拓扑，承载网首选 | 策略能力最强，适合跨 AS 与多地址族 |
| 典型定位 | 企业 IPv6 改造、数据中心 Underlay（小规模） | 运营商与大型承载网、SRv6 Underlay | 企业出口、运营商互联、VPNv6/EVPN 承载 |

**协同原则**：IGP 负责域内拓扑与下一跳可达（含 Locator 与 VTEP 路由），BGP4+ 负责域间与 VPN 路由传递；在 IPv6 数据中心 Underlay 中，TOR 规模小于 100 台常选 OSPFv3，大规模或 SRv6 场景优先 IS-IS；出口多 ISP 场景优先 EBGP4+ 以便精细选路。

---
### 7. 分层排障

| 现象 | 排查方向 |
|---|---|
| OSPFv3 邻居无法建立 | Router ID 未手工指定或冲突；Instance ID 不匹配；区域/Hello 参数不一致；链路本地地址缺失；认证尾部（AT 位）配置不一致 |
| OSPFv3 LSDB 有 LSA 但无路由 | 检查 Router/Network LSA 是否与 Link-LSA、Intra-Area-Prefix-LSA 配合正确；V6 位是否置 1；路由是否被 入方向路由过滤 过滤 |
| IS-IS IPv6 不通 | 未发布 NLPID 142；TLV 232/236 未正确携带；两端拓扑模式（topology ipv6 vs standard）不一致；接口未 在接口上使能 IS-IS IPv6 |
| BGP4+ 无 IPv6 路由 | 未在 `ipv6-family unicast` 下 激活对等体；未 `network` 或 路由引入 发布；EBGP 路由下一跳未改为自身或下一跳不可达 |
| 路由下一跳显示 FE80:: 但不可达 | 未同时指定出接口；邻居缓存未建立或 NS/NA 被阻断；LLA 随接口 MAC 变化而失效 |
| IS-IS 多拓扑与单-hop 互通异常 | 混合拓扑网络未统一开启 MT，双栈流量被导向不支持 IPv6 的节点 |
