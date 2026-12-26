---
title: BGP4+
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, MPLS, IPv6, 拓扑]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/bgp4.md"
---

### 1. 协议定位：MP-BGP 在 IPv6 单播上的应用

#### 1.1 从 BGP-4 到 MP-BGP 再到 BGP4+

传统 BGP-4 的 Update 报文把下一跳固定写在 `NEXT_HOP` 路径属性中，可达前缀直接放在 NLRI 字段里，这两处结构都隐含为 IPv4 地址，因此只能管理 IPv4 单播路由。IETF 在 RFC 4760 中定义了 BGP 多协议扩展（MP-BGP），通过新增路径属性与地址族机制，使 BGP 能够承载 IPv6、组播、VPNv4/VPNv6、EVPN 等多种网络层可达信息，而**不改变 BGP 原有的对等体建连、报文类型、状态机与选路规则**。

MP-BGP 对 IPv6 单播网络的支持特例称为 **BGP4+**。它为 IPv6 单播建立独立的拓扑视图与独立路由表，使 IPv4 与 IPv6 路由信息在控制面相互隔离，各自按相同的 BGP 决策流程优选。BGP4+ 并非新协议，而是同一 BGP 进程下的一个地址族能力；支持 MP-BGP 的设备仍可与仅支持 BGP-4 的设备交互 IPv4 路由，具备良好的后向兼容性。

#### 1.2 地址族与能力协商

MP-BGP 用 **AFI（Address Family Identifier，2 字节）+ SAFI（Subsequent Address Family Identifier，1 字节）** 区分不同网络层协议与路由类型：

| 地址族 | AFI | SAFI | 承载内容 |
|---|---:|---:|---|
| IPv4 单播 | 1 | 1 | 传统 IPv4  unicast 路由 |
| IPv6 单播 | 2 | 1 | BGP4+ 路由 |
| VPNv4 | 1 | 128 | MPLS L3VPN 的 IPv4 路由 |
| VPNv6 | 2 | 128 | MPLS L3VPN 的 IPv6 路由 |
| EVPN | 25 | 70 | 二层/三层 EVPN 路由 |

对等体之间在 Open 报文中通过多协议扩展能力（Multiprotocol Extensions Capability，Capability Code 1）协商支持的地址族；只有当双方都声明了 IPv6 单播能力，并在 `ipv6-family unicast` 视图下激活对等体后，才会交换 IPv6 路由。这一机制使同一对 BGP 邻居可以只跑 IPv4、只跑 IPv6，或同时跑双栈地址族，路由表彼此独立。

---
### 2. 报文扩展：MP_REACH_NLRI 与 MP_UNREACH_NLRI

#### 2.1 两个新增可选非传递属性

BGP Update 报文的结构保持不变，仍由 Withdrawn Routes Length、Withdrawn Routes、Total Path Attribute Length、Path Attributes 与 NLRI 组成。差异体现在 Path Attributes 中新增两类属性：

| 属性 | Type Code | 作用 |
|---|---:|---|
| `MP_REACH_NLRI` | 14 | 发布某地址族的可达路由及其下一跳 |
| `MP_UNREACH_NLRI` | 15 | 撤销某地址族的不可达路由 |

两者均标记为可选非传递（Optional, Non-transitive），不识别该属性的路由器可以忽略而不影响自身 IPv4 路由处理，这是 MP-BGP 后向兼容的关键。

#### 2.2 MP_REACH_NLRI 字段结构

| 字段 | 长度 | 说明 |
|---|---|---|
| Address Family Identifier | 2 字节 | IPv6 时为 2 |
| Subsequent Address Family Identifier | 1 字节 | 单播为 1 |
| Length of Next Hop Network Address | 1 字节 | 下一跳地址长度，通常为 16，携带链路本地地址时为 32 |
| Network Address of Next Hop | 变长 | 通常为对端全球单播地址；同一链路可附带链路本地地址 |
| Reserved | 1 字节 | 必须为 0 |
| Network Layer Reachability Information | 变长 | 若干 `<前缀长度, IPv6 前缀>` 二元组；长度为 0 表示缺省路由 |

MP_UNREACH_NLRI 由 AFI、SAFI 与撤销路由列表组成，每条撤销路由同样采用 `<掩码长度, 路由前缀>` 的格式，前缀长度为 0 时撤销缺省路由。

#### 2.3 与 BGP-4 Update 的对照

BGP-4 用 `NEXT_HOP` 属性与尾部 NLRI 表达 IPv4 路由；BGP4+ 把「下一跳 + 前缀集合」整体封装进 `MP_REACH_NLRI`，而 `ORIGIN`、`AS_PATH`、`MED`、`LOCAL_PREF`、`COMMUNITY` 等路径属性照常携带。因此 BGP4+ 的路由优选仍旧遵循与 BGP-4 完全一致的决策顺序：Preferred-Value → Local_Preference → 本地始发 → AS_Path 长度 → Origin 类型 → MED → EBGP 优于 IBGP → IGP 开销最小 → 等价负载分担等。

---
### 3. 对等体建立与双栈共存

#### 3.1 建连与邻居标识

BGP4+ 对等体同样基于 TCP 179 建立会话，状态机仍为 Idle → Connect → Active → OpenSent → OpenConfirm → Established 六态。Router ID 依旧是 32 位点分十进制格式，与 IPv6 地址无关，通常沿用设备的 IPv4 格式 Router ID；在纯 IPv6 网络中仍需手工或按规则产生一个 32 位 Router ID。

一个重要的双栈设计是：**可以在同一个 BGP 进程下同时建立 IPv4 对等体与 IPv6 对等体**。两者使用不同的对等体地址（如 `10.1.12.2` 与 `2001:DB8:12::2`），分别在 `ipv4-family unicast` 与 `ipv6-family unicast` 下使能，各自的会话与路由表完全独立；IPv6 对等体的可达性依赖底层 IPv6 路由或直连链路，与 IPv4 对等体是否建立无必然关系。

#### 3.2 下一跳可达性

BGP4+ 的 `MP_REACH_NLRI` 下一跳通常是全球单播地址；当同一链路上同时携带链路本地地址时，下一跳字段长度为 32 字节。对 IBGP 而言，从 EBGP 学来的路由在向 IBGP 对等体反射时默认不改变下一跳，若内部设备不具备该外部下一跳的 IPv6 可达性，需要在边界设备上配置 IPv6 下一跳本地化，与 IPv4 场景的处理逻辑一致。

#### 3.3 路由注入方式

IPv6 路由进入 BGP4+ 的方式与 IPv4 对应：

- 宣告 IPv6 网段：精确宣告路由表中已存在的 IPv6 网段，可挂载 路由策略 修改属性；
- 引入外部协议路由：引入静态、OSPFv3、IS-IS(IPv6) 或直连路由，需注意引入环路与路由策略过滤；
- MP-BGP 从其他对等体学习后按通告原则继续传递，IBGP 全互联或路由反射器（RR）机制同样适用，RR 的 `Originator_ID` 与 `Cluster_List` 防环在 IPv6 地址族下照常工作。

---
### 4. 与 IPv4 BGP 的异同总览

| 对比维度 | BGP-4（IPv4 单播） | BGP4+（IPv6 单播） |
|---|---|---|
| 协议定位 | 基础 BGP | MP-BGP 的 IPv6 单播地址族，非新协议 |
| 会话承载 | TCP 179，IPv4 地址 | TCP 179，IPv6 地址 |
| Router ID | 32 位点分十进制 | 同为 32 位点分十进制，与 IPv6 无关 |
| 路由载体 | `NEXT_HOP` + NLRI | `MP_REACH_NLRI` / `MP_UNREACH_NLRI` |
| AFI / SAFI | 1 / 1 | 2 / 1 |
| 地址族激活 | `ipv4-family unicast` 下 激活对等体 | `ipv6-family unicast` 下 激活对等体 |
| 路由表 | IPv4 BGP 路由表 | 独立 IPv6 BGP 路由表 |
| 路由优选规则 | 完整 11 条决策链 | 完全相同 |
| 路由策略工具 | filter-policy / route-policy / 前缀列表 / ACL6 | 同套工具，匹配用 IPv6 前缀列表与 ACL6 |
| 与对端兼容性 | — | 与仅支持 BGP-4 的设备仍可交互 IPv4 路由 |

---
### 5. 分层排障与工程要点

| 故障现象 | 常见原因 | 排查与处置 |
|---|---|---|
| IPv6 对等体无法 Established | 只在 BGP 进程下定义 peer，未在 IPv6 单播地址族下激活对等体；IPv6 底层不可达；TCP 179 被过滤 | IPv6 对等体详细信息 查看状态与错误码，先验证 IPv6 连通性 |
| 对等体 Established 但无 IPv6 路由 | 未宣告本地网段或宣告前缀不在本地 IPv6 路由表中；未引入外部路由；策略过滤 | 核对 IPv6 路由表 与 BGP4+ 路由表 |
| IBGP 路由表有条目但非最优 | EBGP 下一跳未改为本地；下一跳 LLA 与出接口未正确关联 | 配置 下一跳本地化，检查下一跳可达性 |
| 双栈路由相互串扰 | 误把 IPv4 peer 在 IPv6 地址族下使能，或路由策略前缀列表类型用错 | 分别检查 BGP 对等体表 与 相关状态与统计信息，IPv6 匹配用 IPv6 前缀列表 |
| 抓包看不到 `NEXT_HOP` 属性 | 属正常现象，IPv6 路由下一跳封装在 `MP_REACH_NLRI`（Type 14）中 | 核对 Update 报文的 Path Attributes 中 Type 14 字段 |
| 路由反射器下 IPv6 路由丢失 | RR 客户端关系仅在 IPv4 地址族配置，IPv6 地址族未配置 路由反射客户端 | 在 `ipv6-family unicast` 下单独配置 RR 客户端 |

**规划建议**：IPv4/IPv6 双栈 BGP 应在两个地址族下分别设计路由策略、RR 拓扑与聚合边界，避免假定一套配置自动覆盖另一地址族；若骨干仅支持 IPv6 而需承载 IPv4 业务，可考虑 6PE/6VPE 等 MP-BGP 扩展方案。

---
### 6. 术语表、资料索引与自测题

#### 6.1 术语表

| 术语 | 含义 |
|---|---|
| MP-BGP | RFC 4760 定义的多协议 BGP 扩展，通过地址族与扩展属性承载多种网络层协议 |
| BGP4+ | MP-BGP 对 IPv6 单播的支持，使用 AFI 2 / SAFI 1 |
| `MP_REACH_NLRI` | 类型 14 的可选非传递属性，发布可达路由及下一跳 |
| `MP_UNREACH_NLRI` | 类型 15 的可选非传递属性，撤销不可达路由 |
| AFI / SAFI | 地址族标识与子地址族标识，共同区分路由类型 |
| 下一跳本地化 | 向 IBGP 对等体通告时将下一跳改为本地地址 |

#### 6.2 资料索引

- HCIP-Datacom-Advanced R&S Technology V1.0 培训教材：BGP4+ 原理与配置（p223–230）。
- HCIE-Datacom V1.0 培训教材：BGP4+ 概述、地址族、NLRI 属性与双栈配置举例（p689–701）。
- HCIP-Datacom-Core Technology V1.0 培训教材：BGP 基础、路径属性、选路规则与路由反射器（p260–420）。

#### 6.3 自测题

1. BGP4+ 是一个全新的自治系统路由协议吗？它与 BGP-4 的兼容性如何体现？
2. MP_REACH_NLRI 与 MP_UNREACH_NLRI 的属性类型编号是多少？其可选非传递特性有何意义？
3. 写出 BGP4+ 对应的 AFI 与 SAFI 取值，并说明 MP_REACH_NLRI 中各字段的作用。
4. 为什么在双栈 BGP 中必须分别在 `ipv4-family unicast` 与 `ipv6-family unicast` 下执行 激活对等体？
5. Router ID 在 BGP4+ 中采用什么格式？与 IPv6 地址是否有关？
6. BGP4+ 的路由优选规则与 BGP-4 是否相同？请列举前几条关键决策依据。
7. 从 EBGP 学到的 IPv6 路由向 IBGP 对等体传递时，若下一跳不可达应如何处理？
8. 在 IPv6 对等体已 Established 但路由表为空时，应按什么顺序排查？

<details>
<summary>参考答案</summary>

1. 不是新协议，而是 MP-BGP 在 IPv6 单播地址族上的应用；它保留 BGP 的会话、报文与选路机制，且不支持 MP-BGP 的设备仍可与其交互 IPv4 路由。
2. 分别为 Type 14 与 Type 15；可选非传递意味着不识别该属性的设备可忽略它而不影响 IPv4 路由处理，从而实现后向兼容。
3. AFI=2、SAFI=1；MP_REACH_NLRI 依次包含 AFI、SAFI、下一跳长度、下一跳地址、保留字节（0）与 NLRI 前缀列表。
4. 进程视图下的 `peer` 仅定义对等体，只有在其所属地址族下 `enable` 后才交换该地址族的路由；两个地址族的会话与路由表相互独立。
5. 仍为 32 位点分十进制格式，与 IPv6 地址无关，通常沿用设备统一的 Router ID。
6. 相同。依次为 Preferred-Value、Local_Preference、本地始发优先、AS_Path 长度、Origin 类型、MED、EBGP 优于 IBGP、到下一跳 IGP 开销等。
7. 在 EBGP 边界对 IBGP 对等体配置 IPv6 下一跳本地化，把下一跳改为本设备地址，并检查 IPv6 底层可达性。
8. 先确认本地 IPv6 路由表中存在待宣告网段，再核对 路由宣告或引入 与路由策略是否放行，最后查看 BGP4+ 路由表 确认是否因下一跳不可达而未优选。

</details>
