---
title: BGP
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, MPLS, VPLS, IPv6]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/bgp.md"
---

### 1. 协议定位与演进背景

#### 1.1 从 EGP 到路径矢量协议

自治系统（AS）概念出现后，AS 之间最初使用外部网关协议 EGP 交换可达性。EGP 只负责通告路由，既不控制路径优选，也没有环路避免机制，难以适应互联网规模扩张。1989 年发布的首个 BGP RFC（RFC 1105，BGP-1）引入了自治系统路径的概念；1990 年 RFC 1163（BGP-2）加入路径属性，使 BGP 具备了基于属性进行选路与策略控制的能力；1994 年起使用的 BGP-4 成为无类域间路由协议；2006 年后 IPv4 单播以 RFC 4271 定义的 BGP-4 为准，而 IPv6、VPN、EVPN 等多地址族则依托 RFC 4760 的 MP-BGP 扩展。

BGP 通常被称为**路径矢量（Path-Vector）路由协议**：每条路由附带一串描述其传播经历与特征的路径属性，而非仅仅一个代价数值。这让 BGP 可以在 AS 级别依据策略施加精细控制，也决定了它承担的是「自治系统之间以及大型 AS 内部骨干」的路由传递职责，而不是替代 OSPF/IS-IS 这类 IGP 去发现详细的链路拓扑。

#### 1.2 核心特征

| 特征 | 说明 |
|---|---|
| 传输层 | 基于 TCP，端口号 179；对等体无需直连，只要 TCP 可达即可建邻居 |
| 更新方式 | 触发式增量更新，不周期性刷新整张路由表 |
| 承载能力 | 可承载数十万乃至更多路由前缀，支撑大规模网络 |
| 控制能力 | 依托丰富路径属性与路由策略，灵活决定选路和发布范围 |
| 扩展能力 | 通过 MP-BGP 地址族支持 IPv6、组播、VPNv4、EVPN、SR Policy 等 |
| 稳定性 | 支持路由聚合与路由衰减，抑制频繁振荡 |

#### 1.3 典型企业应用

大型企业不同分支或总部与分支可能分属不同 AS，通过 BGP 传递路由；企业与运营商之间也常以 EBGP 互通，使企业获得到达运营商的具体路由、运营商获知企业内网前缀。在更广的层面，BGP 还是 BGP/MPLS IP VPN、EVPN Overlay、SD-WAN 控制通道以及 SR Policy 路径下发的基础承载协议。

---
### 2. 基本概念与对等体关系

#### 2.1 发言者与对等体

运行 BGP 的路由器称为 **BGP 发言者（BGP Speaker）**；彼此建立会话、交换 BGP 路由表的两台设备互为 **对等体（Peer）**。按所处 AS 是否相同，对等体关系分为两类：

- **EBGP（External BGP）**：分属不同 AS 的设备之间建立。要求两端 AS 号不同，且 `peer` 指定的对等体地址路由可达、TCP 连接能正常建立。
- **IBGP（Internal BGP）**：同一 AS 内部设备之间建立。IBGP 对等体无需直连，通常借助 Loopback 地址和 IGP 可达性建立稳定会话。

#### 2.2 Router ID 与双 TCP 连接处理

BGP Router ID 用于标识路由器，未显式配置时继承系统视图下的 Router ID；工程上建议手工指定为 Loopback 地址以保证稳定。

由于双方都可能先发起 TCP 连接，建邻过程中会出现两条到 179 端口的 TCP 连接。双方交换 Open 报文并获知对端 BGP Identifier 后，比较本端与对端 Router ID：**Router ID 较小的一方关闭自己主动发起的连接，保留由对端发起的连接**用于后续报文交互，从而避免重复会话。

#### 2.3 核心表项与查看命令

| 表项 | 命令 | 关键字段 |
|---|---|---|
| 对等体表 | BGP 对等体表 | Peer、V（版本）、AS、MsgRcvd/MsgSent、OutQ、Up/Down、State、PrefRcv（收到的前缀数） |
| BGP 路由表 | BGP 路由表 | Network、NextHop、MED、LocPrf、PrefVal、Path/Ogn；状态位 `*`（有效）、`>`（最优）、`i`（内部）、`s`（抑制）、`d`（衰减）、`S`（Stale） |
| 路由详细信息 | 该前缀的 BGP 路由详情 | From、Original nexthop、Relay IP Nexthop、AS-path、Origin、MED、Local_Pref、IGP cost、not preferred for ... 等选路失败原因 |

同一目的地若存在多条 BGP 路由，路由表会全部列出，但通常只标记一条为最优并加载到全局路由表（配置负载分担时可同时加载多条等价路由）。

在华为 VRP 中，BGP 协议的缺省优先级为 255（外部与内部 BGP 路由均如此），低于直连、静态及常见 IGP；但当路由通过 BGP 传播到企业边界时，管理员常通过策略调整优先级或属性以控制选路。

---
### 3. 报文体系与字段语义

#### 3.1 通用报文头

BGP 所有报文共用 19 字节报文头，封装于 TCP 段中：

| 字段 | 长度 | 说明 |
|---|---|---|
| Marker | 16 B | 全为 1，用于标明报文边界；启用认证时可用于认证相关数据 |
| Length | 2 B | 含报文头的总长度（字节） |
| Type | 1 B | 1 Open、2 Update、3 Notification、4 Keepalive、5 Route-refresh |

#### 3.2 五种报文

| Type | 报文 | 发送时机 | 作用 |
|---|---|---|---|
| 1 | Open | TCP 连接建立后 | 协商 AS 号、版本、Hold Time、BGP Identifier 与可选能力 |
| 2 | Update | 建邻后有路由变化 | 发布可达路由（NLRI + Path Attributes）或撤销路由（Withdrawn Routes） |
| 3 | Notification | 检测到错误 | 携带 Error Code/Subcode/Data 告知错误原因，随即中断会话 |
| 4 | Keepalive | 周期性或确认 Open | 只有报文头、无附加字段；确认邻居并维持连接 |
| 5 | Route-refresh | 路由策略变更后 | 按 AFI/SAFI 请求对端重发路由，实现不中断会话的软复位 |

**Open 报文**关键字段：Version（BGP-4 为 4）、My AS、Hold Time（双方协商取较小值，典型缺省 180s，Keepalive 通常为其 1/3 即 60s）、BGP Identifier、Opt Parm Length 与 Optional Parameters（用于协商 Route-refresh、MP-BGP 多协议支持、4 字节 AS 能力、认证等）。

**Update 报文**可把具有相同路径属性的多条路由放在 NLRI 中一并通告，同时在 Withdrawn Routes 中列出撤销的前缀；路径属性以 TLV 形式编码。

**Route-refresh 与软复位**：若双方协商支持 Route-refresh，策略变更后可用 `refresh bgp` 让对端重发指定地址族路由，在不中断 TCP 连接的前提下重新应用入方向策略；若对端不支持，可预先配置 `keep-all-routes` 保留原始路由以便本地重新计算（缺省未开启，需额外内存）。

---
### 4. 对等体状态机与建邻过程

#### 4.1 六个状态

| 状态 | 行为 |
|---|---|
| **Idle** | 初始状态，拒绝连接请求；收到 Start 事件（配置/重置 BGP 进程等）后准备资源并进入 Connect |
| **Connect** | 启动连接重传定时器并等待 TCP 完成；成功则发 Open 进入 OpenSent；失败转 Active；定时器超时未响应则继续尝试并停留在 Connect |
| **Active** | 主动反复尝试建立 TCP；成功则发 Open 转 OpenSent；失败停留 Active；定时器超时转回 Connect |
| **OpenSent** | 已发出 Open 并等待对端 Open；校验 AS 号、版本、认证等参数，正确则发 Keepalive 转 OpenConfirm；错误则发 Notification 回 Idle |
| **OpenConfirm** | 等待 Keepalive 或 Notification；收到 Keepalive 转 Established，收到 Notification 回 Idle |
| **Established** | 会话建立，可交换 Update、Keepalive、Route-refresh、Notification；收到正确 Update/Keepalive 保持连接，Route-refresh 不改变状态，错误或拆链则回 Idle |

#### 4.2 建邻时序与常见停滞点

典型时序为：先启动方以随机源端口向对端 179 端口发起 TCP 三次握手 → 双方互发 Open 协商参数 → 互发 Keepalive 确认 → 进入 Established 后通过 Update 通告路由。

- **长期停在 Idle**：常见原因是缺少到对等体地址的路由，或 TCP 连接无法发起（例如Peer 地址配置错误、源接口未指定或 ACL 阻断 179 端口）；
- **Connect/Active 反复切换**：对端未启动 BGP、TCP 不可达、认证或 GTSM 丢弃报文；
- **OpenSent/OpenConfirm 失败**：AS 号不匹配、BGP 版本或 Hold Time 协商失败、Router ID 冲突、能力参数不兼容，通常会收到 Notification 并回退 Idle；
- **Established 但学不到路由**：需检查策略过滤、路由是否存在于本地 IP 路由表、下一跳是否可达、是否触发水平分割或路由反射规则。

---
### 5. 路由生成、聚合与通告原则

#### 5.1 BGP 不自行发现拓扑

与 IGP 不同，BGP 本身不通过链路状态计算产生路由，而是把已存在于全局 IP 路由表中的条目注入 BGP 路由表，再通过 Update 传播给对等体。注入方式有两种：

- **`network`**：精确注入，要求目的网段与掩码必须已存在于 IP 路由表中，否则注入失败；Origin 属性为 IGP（`i`），可控性最好；
- **路由引入**：批量重分发直连、静态、OSPF、IS-IS 等协议的路由，适合路由条目多的场景，Origin 为 Incomplete（`?`），需配合路由策略过滤以免引入过多前缀。

#### 5.2 路由聚合

手工聚合使用 手动聚合，在本地 BGP 表中新增一条聚合路由（原明细仍在），配合 `detail-suppressed` 可只向对等体发布聚合路由而抑制明细。自动聚合由 `summary automatic` 开启，按自然网段聚合且只通告聚合结果，粒度粗、现网较少使用。聚合能减轻设备负担并隐藏明细震荡，但会丢失原明细的 AS_Path 信息，因此通常需要 `as-set` 参数把明细 AS 号以无序集合形式带入聚合路由以防环路，同时产生 `Atomic_Aggregate` 预警标记与 `Aggregator` 信息（记录执行聚合设备的 AS 号与 Router ID）。

#### 5.3 四条路由通告原则

| 原则 | 内容 | 目的与后果 |
|---|---|---|
| 一 | 只把自己**最优**的 BGP 路由发布给对等体 | 避免次优通告；BGP 路由表 中 `>` 标记决定发送内容 |
| 二 | 从 **EBGP** 学到的路由可发布给所有 EBGP 与 IBGP 对等体 | 实现 AS 间路由向域内扩散 |
| 三 | 从 **IBGP** 学到的路由**不再发布给其他 IBGP 对等体**（IBGP 水平分割） | 防止 AS 内部环路；代价是要求 IBGP 全互联或部署路由反射器/联邦 |
| 四 | **BGP 同步原则**：从 IBGP 学到的路由，除非本设备同时通过 IGP（含静态）也学到该路由，否则不得使用或通告给 EBGP 对等体 | 避免穿越 AS 内非 BGP 路由器时因无路由而丢包；现代网络通常以 IBGP 全互联或 MPLS 转发规避，同步多已关闭 |

**水平分割的成因推演**：若 R2 将路由传给 IBGP 对等体 R3，R3 又转给 R1，R1 再转回 R2，由于 AS 内部没有 AS_Path 变化用于防环，就会形成环路。禁止 IBGP 到 IBGP 的再传播是最直接的防环手段；由此带来的可达性问题则需通过全互联 IBGP 会话，或通过 RR 有控制地反射并附加防环属性来解决。

---
### 6. 路径属性分类体系

路径属性随 Update 报文传递，是 BGP 策略与选路的核心数据。按「是否必须被所有实现识别」和「不识别时是否继续传递」分为四类：

| 类别 | 含义 | 代表属性 |
|---|---|---|
| **公认必遵**（Well-known Mandatory） | 所有 BGP 实现必须识别，且必须出现在每条 Update 中 | Origin、AS_Path、Next_Hop |
| **公认任意**（Well-known Discretionary） | 所有实现必须识别，但可按需携带 | Local_Preference、Atomic_Aggregate |
| **可选过渡**（Optional Transitive） | 不要求所有实现识别；不识别时仍接收并继续通告 | Community、Aggregator、AS4_Path |
| **可选非过渡**（Optional Non-transitive） | 不识别则忽略且不继续通告 | MED、Originator_ID、Cluster_List、Preferred-Value（本地） |

这套分类决定了新特性的兼容策略：过渡属性可穿越不支持该特性的中间设备，非过渡属性则只在能识别的设备之间生效。

---
### 7. 核心路径属性详解

#### 7.1 AS_Path

公认必遵属性，记录路由从源到当前所经过的 AS 号序列。向 **EBGP** 对等体通告时，路由器在本地 AS 号追加到路径列表前端；向 **IBGP** 对等体通告时保持不变。

两项核心作用：

1. **EBGP 防环**：路由器收到一条 AS_Path 中包含自身 AS 号的路由时直接丢弃，这是 AS 之间无环的根本机制；
2. **路径优选**：在其他条件相同时，AS_Path 越短（AS 号个数越少）越优。

**聚合与 AS_SET**：聚合后原 AS_Path 丢失，可能产生环路；配置 `as-set` 后聚合路由携带由明细路由 AS 号组成的无序集合（以 `{ }` 表示），使沿途设备仍能检测自身 AS。AS_Path 类型还包括 AS_SEQUENCE（有序序列）、AS_SET（无序集合）以及联邦场景下的 AS_CONFED_SEQUENCE / AS_CONFED_SET。

**策略修改**：通过 追加 AS_Path 可以 `additive`（在前追加）、`overwrite`（替换）或清空；追加自身以外的 AS 号常人为拉长路径以降低优先级，需谨慎避免AS 号冲突引发意外丢弃。

#### 7.2 Origin

公认必遵属性，标识路由进入 BGP 的方式：

| 类型 | 标记 | 产生方式 | 优选顺序 |
|---|---|---|---|
| IGP | `i` | `network` 注入、聚合路由 | 最高 |
| EGP | `e` | 由 EGP 学习（历史遗留） | 居中 |
| Incomplete | `?` | 路由引入 引入或其他方式 | 最低 |

同目的地其他条件相同时，按 `IGP > EGP > Incomplete` 优选。

#### 7.3 Next_Hop

公认必遵属性，指定到达目标前缀的下一跳 IP。BGP 路由被使用时，其 Next_Hop 必须在本地 IP 路由表中**迭代可达**，否则该路由无效（不参与优选）。缺省设置规则：

- 向 EBGP 对等体发布路由时，下一跳设为本端建立该会话的 TCP 源地址；
- 本地始发路由发布给 IBGP 对等体时，下一跳同样设为本端更新源地址；
- 把从 EBGP 学到的路由传递给 IBGP 对等体时，**缺省保持原 Next_Hop 不变**；
- 若收到的路由 Next_Hop 与 EBGP 对等体同处一个网段，则保持不变继续传递。

典型问题：AS 边界路由器 R2 把来自 EBGP 对端 R1（下一跳 10.0.12.1）的路由传给 IBGP 对端 R3 时，若 AS 内 IGP 未发布 10.0.12.0/24 网段，R3 的下一跳迭代失败，路由即使收到也无效。解决办法是在 R2 上对该 IBGP 对等体配置 下一跳本地化，把下一跳改为 R2 自身的更新源地址（该地址通常在 IGP 中可达）。

#### 7.4 Local_Preference

公认任意属性，用于告诉**本 AS 内部**设备哪条路径是离开 AS 的首选出口。数值越大越优，缺省 100，可用 BGP 缺省 Local_Preference 设置 修改缺省值。

该属性只在 IBGP 对等体之间传递，**不会跨越 EBGP 边界**：向 EBGP 发布路由时不能携带 Local_Preference，若收到则按错误处理；对端收到路由后会在本地赋予缺省值。因此通常在 AS 边界路由器的 **Import 方向**通过策略为入方向路由设置 Local_Preference，从而影响本 AS 内部所有设备的出口选择，属于「控制出方向流量」的首选工具。

---
### 8. 扩展路径属性与策略标记

#### 8.1 Community（团体属性）

可选过渡属性，本质是对路由打的 32 位标记，使策略可以基于「业务类别」而非逐条前缀匹配，大幅简化大规模策略维护。表示形式有十进制整数或 `AA:NN`（前 16 位常为 AS 号，后 16 位为自定义编号）。

RFC 1997 定义的公认团体值：

| 团体值 | 数值 | 行为 |
|---|---|---|
| Internet | 0x00000000 | 缺省属性，可向任何 BGP 对等体发送 |
| No_Advertise | 0xFFFFFF02 | 收到后不向任何 BGP 对等体发送 |
| No_Export | 0xFFFFFF01 | 不向 AS 外发送（联邦内可传） |
| No_Export_Subconfed | 0xFFFFFF03 | 不向 AS 外及其他子 AS 发送 |

应用模式：在源 AS 为生产网、办公网路由分别标记 `100:10`、`100:20`，下游 AS 只需按 Community 值执行差异化策略，无需维护庞大前缀列表。策略中可用 设置 Community 属性 追加标记。

#### 8.2 MED（多出口鉴别器）

可选非过渡属性，用于向**外部 AS** 建议进入本 AS 的首选入口，数值越小越优。与 Local_Preference 的方向正好相反：Local_Preference 影响本 AS 的**出口**，MED 影响外部 AS 进入本 AS 的**入口**。

默认行为要点：

- 缺省仅比较来自**同一相邻 AS** 的路由 MED；若需跨不同相邻 AS 比较，需启用 `compare-different-as-med`；
- 本地通过 `network` 或 路由引入 引入的路由，MED 继承 IGP Metric（直连与静态为 0）；`default med` 只影响 路由引入 与聚合路由；
- 在 IBGP 之间传递时 MED 被保留；但把从 BGP 对等体学到的路由再传给 EBGP 对等体时缺省**不携带 MED**，即「MED 不跨 AS 传递」。

#### 8.3 聚合相关属性与 Preferred-Value

- **Atomic_Aggregate**（公认任意）：仅作为预警标记，表示聚合可能丢失了原始路径属性；收到该标记的设备继续通告时必须保留，且不得将路由再度明细化；
- **Aggregator**（可选过渡）：记录执行聚合设备的 AS 号与 Router ID；
- **Preferred-Value**（华为私有）：仅在本地有效、不向任何对等体传递，取值 0～65535，越大越优，通常通过 Import 策略为本机选路设定优先级，是华为设备上最高优先级的选路比较项。

---
### 9. BGP 路由优选完整规则

当到达同一目的网段存在多条候选路由时，BGP 按严格顺序逐条比较，某一条规则分出胜负即停止，不再向下比较。华为 VRP 的优选顺序如下：

| 次序 | 规则 | 关键说明 |
|---|---|---|
| 前提 | 丢弃 Next_Hop 不可达的路由 | 下一跳迭代失败则根本不参与优选 |
| 1 | Preferred-Value 最大 | 华为私有，本地有效 |
| 2 | Local_Preference 最大 | 仅在本 AS 内比较，缺省 100 |
| 3 | 本地始发优于对等体学习 | 本地来源优先级：手动聚合 > 自动聚合 > network > import-route > 对等体学习 |
| 4 | AS_Path 最短 | AS 号个数少者优先（不比较 AS 号大小） |
| 5 | Origin 最优 | IGP > EGP > Incomplete |
| 6 | MED 最小 | 缺省只比较同一相邻 AS 的路由；未携带视为 0 |
| 7 | EBGP 路由优于 IBGP 路由 | 来自 EBGP 对等体的优先 |
| 8 | 到 Next_Hop 的 IGP Metric 最小 | 选择离本设备最近的出口边界 |
| 9 | Cluster_List 最短 | 经由反射器次数少者优先；直传路由无 Cluster_List，长度视为 0 |
| 10 | Router ID / Originator_ID 最小 | 若携带 Originator_ID 则比较它，否则比较通告者 Router ID |
| 11 | 对等体 IP 地址最小 | 上述全部相同时的比较兜底 |

#### 9.1 规则应用中的典型推演

**下一跳可达性优先于一切属性**：若 EBGP 路由进入 AS 后，边界路由器未对 IBGP 对等体使用 下一跳本地化，且 IGP 未发布外部互联段，则内部设备收到的路由 Next_Hop 不可达，即使 Local_Preference 很高也不会被选中。排障时应先确认 BGP 路由表 中该前缀是否带 `*` 有效标记。

**出口与入口的控制手段分工**：希望本 AS 用户访问外部某网段时走指定出口，应在边界路由器的入方向提高该路径的 **Local_Preference**（规则 2）；希望外部 AS 访问本 AS 某网段时走指定入口，应在向 EBGP 发布时设置较小的 **MED**（规则 6）；只影响本台设备的选路可用 **Preferred-Value**（规则 1）。

**本地始发优先级**（规则 3）意味着即使对等体通告了更短的 AS_Path，本设备手动聚合生成的同前缀路由仍会胜出；自动聚合按自然网段聚合且不带 Atomic_Aggregate，手动聚合更精细。

#### 9.2 等价负载分担

BGP 默认只优选一条路由装入转发表。配置负载分担后，满足以下条件的路由可同时加载：Preferred-Value 相同、Local_Preference 相同、同为聚合或同为非聚合、AS_Path 长度相同（默认还要求 AS_Path 完全相同，可用 `load-balancing as-path-ignore` 放宽）、Origin 类型相同、MED 相同、同为 EBGP 或同为 IBGP、AS 内 IGP Metric 相同。公网场景中 IBGP 与 EBGP 路由之间不能形成负载分担，系统按最优路由的类型决定参与分担的范围。

---
### 10. IBGP 全互联与路由反射器

#### 10.1 全互联的代价与 RR 的引入

IBGP 水平分割要求 AS 内所有运行 BGP 的路由器两两建立 IBGP 会话，才能让 EBGP 引入的路由传遍全 AS。当设备数量为 n 时，需维护 n(n−1)/2 条 TCP 与 BGP 连接，配置与资源开销迅速失控。路由反射器（RR）允许放宽水平分割，由 RR 把学到的 IBGP 路由有控制地反射给其他 IBGP 对等体，从而免于全互联。

#### 10.2 角色与三条反射规则

RR 场景中存在 RR、Client（客户机）、Non-Client（非客户机）三类角色；Client 本身无需感知 RR 的存在，只需在 RR 上用 指定路由反射器客户端 指定。非客户机之间以及非客户机与 RR 之间仍需保持 IBGP 全互联。

| 来源 | RR 的转发动作 |
|---|---|
| 来自 Non-Client 的 IBGP 路由 | 反射给**所有 Client** |
| 来自 Client 的 IBGP 路由 | 反射给**所有 Non-Client 以及除该 Client 外的其他 Client** |
| 来自 EBGP 对等体的路由 | 按常规**发送给所有 Client 与 Non-Client** |

RR 只反射自己使用的**最优** BGP 路由，且反射时不修改 Next_Hop、AS_Path、Local_Preference、MED 四个属性，否则可能破坏路径判断并引发环路。

#### 10.3 反射环路的防护

反射打破了 IBGP 水平分割，AS 内部不再有 AS_Path 变化用于防环，因此 RR 引入两个可选非过渡属性：

- **Originator_ID**：值为本 AS 内始发该路由的路由器 Router ID，由第一个 RR 创建且后续 RR 不修改；设备收到 Originator_ID 等于自身 Router ID 的 IBGP 路由时忽略更新；
- **Cluster_List**：路由反射簇由 RR 及其 Client 组成，每簇有唯一 Cluster_ID（缺省取 RR 的 BGP Router ID）。路由每经过一次反射，该簇 Cluster_ID 被追加到 Cluster_List 前端；RR 收到路由若发现列表中已包含自身 Cluster_ID，则判定成环并忽略。

#### 10.4 常见 RR 组网

| 组网形式 | 特点 |
|---|---|
| 备份 RR | 同一集群内配置两台或多台 RR，使用**相同 Cluster_ID**，客户机与所有 RR 建 IBGP，提供物理冗余；主备 RR 收到对方反射的路由会因 Cluster_ID 相同而丢弃 |
| 多集群同级 RR | 一个 AS 内划分多个簇，各簇 RR 互为 Non-Client 并全互联，提供链路与会话双重逻辑冗余 |
| 分级 RR | 按网络层次部署多级 RR，顶层 RR 全互联；层次越多节省的会话数越多，但可替代路径减少、负载分担能力下降 |

---
### 11. 路由控制工具与策略逻辑

#### 11.1 策略工具与匹配逻辑

- **filter-policy**：在 BGP IPv4 单播地址族下，入方向路由过滤 过滤全局接收的路由（决定是否进入 BGP 路由表），出方向路由过滤 限制本地对外发布的路由；在 OSPF 中 export 用于限制引入，二者语义不同；
- **route-policy**：由多个节点（node）构成，节点之间为「或」关系，节点内部多个 匹配条件 条件之间为「与」关系；匹配成功执行 执行语句 修改属性，后续节点不再处理；未匹配的路由按末尾隐含 deny 丢弃（需显式配置 permit node 放行其余路由）；
- **策略方向**：对入方向路由应用策略 在接收时修改入方向属性，`export` 在发布时修改出方向属性。Local_Preference 通常在 Import 设置，MED 在 Export 设置。

#### 11.2 AS_Path Filter 与正则表达式

AS_Path Filter 是 BGP 专有匹配工具，用正则表达式匹配 AS_Path 字符串。常用表达式元素：`.` 匹配任意单字符，`^` 行首，`$` 行尾，`_` 匹配分隔符（空格、逗号、花括号等），`.*` 匹配所有，`^$` 匹配本 AS 始发（无 AS 号）的路由。

| 表达式 | 含义 |
|---|---|
| `_101$` | 始发于 AS 101 的路由 |
| `^100_` | 经过 AS 100 的路由 |
| `^(100\|200)$` | AS_Path 恰为 100 或恰为 200 |
| `^10[012349]$` | 匹配单一 AS 号 100/101/102/103/104/109 |
| `.*` | 匹配全部路由，常作为末尾放行规则 |

同一编号下多条规则为「或」关系，可直接在 对等体 AS_Path 过滤器 中调用，也可嵌入 route-policy 的 AS_Path 过滤器匹配条件。

#### 11.3 Community Filter

Community 属性适合按业务类别批量控制路由。基本 Community Filter 按具体团体值匹配（同一条命令中多个值之间为「与」关系，多条 permit 规则之间为「或」关系）；高级 Community Filter 用正则表达式匹配团体值。典型用法是在源端为不同业务打标，在下游按 Community 过滤或调整属性，避免维护海量前缀列表。

#### 11.4 ORF（出口路由过滤）

当本端只希望接收部分路由、而对端又不便为每台设备维护独立出口策略时，可启用基于前缀的 ORF：接收方通过 对入方向路由应用前缀过滤 定义所需前缀，并用 向外声明基于前缀的 ORF 能力 把该过滤条件通过 Route-refresh 机制推送给对端，对端据此只发送所需路由，从源头减少 Update 报文与本机过滤开销。可用 相关状态与统计信息 查看收到的 ORF 条目。

---
### 12. 对等体组、安全与 4 字节 AS 号

#### 12.1 对等体组（Peer Group）

大型 BGP 网络中大量对等体共享相同策略，逐台配置重复且易错。对等体组把具有相同策略的对等体归为一组，成员自动继承组配置，修改组配置即同步影响所有成员；单个成员仍可覆盖部分参数。分 `internal`（IBGP 组）与 `external`（EBGP 组），可显著简化配置并提升路由打包与更新效率。

#### 12.2 安全机制

BGP 面临两类主要威胁：非法设备建立邻居并注入伪造路由污染路由表；攻击者伪造合法 BGP 报文大量上送控制面导致 CPU 过载。

| 机制 | 原理与配置 |
|---|---|
| MD5 认证 | 在 TCP 层验证报文，配置简单但为单一静态口令，更换需人工干预：配置对等体认证口令 |
| Keychain 认证 | 维护随时间自动切换的密钥链，安全性与运维连续性更好，配置较复杂：`peer <ip> keychain <name>` |
| GTSM（通用 TTL 安全） | 校验收到的 BGP 报文 IP 头 TTL 是否落在 `[255−hops+1, 255]` 范围内，丢弃范围外报文，防止远端伪造「合法」直连 BGP 报文攻击控制面；直连邻居配置 `valid-ttl-hops 1`，可配合 `gtsm default-action drop` 设置默认丢弃 |

注意 GTSM 主要防范非法报文攻击与 TTL 欺骗，并不能单独替代邻居认证来阻止合法网段内的非法邻居建立。

#### 12.3 4 字节 AS 号

早期 AS 号为 2 字节（1～65535），耗尽后扩展到 4 字节（支持点分十进制格式如 `1.1` 表示 65537）。为兼容旧设备，协议定义 Open 能力码 `0x41` 声明 4 字节能力，并定义 `AS_TRANS = 23456` 作为过渡占位值，以及两个可选过渡属性 `AS4_Path` 与 `AS4_Aggregator`：New Speaker 与 Old Speaker 互通时，在 AS_Path 中使用 23456 占位，同时用 AS4_Path 透明携带真实 4 字节 AS 号，Old Speaker 不识别也可继续传递。调整 4 字节 AS 号显示格式会影响 AS_Path 正则表达式与扩展团体过滤器的匹配结果，需谨慎评估。

---
### 13. MP-BGP 与 BGP4+

#### 13.1 多协议扩展的动因

BGP-4 的 Next_Hop、Aggregator 与 NLRI 字段均针对 IPv4 单播设计。为承载 IPv6、组播、VPNv4、EVPN 等多种网络层协议，MP-BGP 引入**地址族（AFI/SAFI）**概念与两个新路径属性，而原有报文机制与选路流程保持不变：

- **MP_REACH_NLRI**：发布可达路由及其对应网络层下一跳；
- **MP_UNREACH_NLRI**：撤销不可达路由。

AFI 标识网络层协议（如 IPv4=1、IPv6=2、L2VPN=25），SAFI 标识后继地址族（如单播=1、组播=2、EVPN=70）。常用地址族包括 IPv4 单播、IPv4 组播、IPv6 单播、VPNv4、VPNv6、EVPN 等。

#### 13.2 BGP4+

MP-BGP 对 IPv6 单播的支持称为 **BGP4+**。它为 IPv6 建立独立拓扑与路由表，与 IPv4 单播路由相互隔离；双栈部署时需在 IPv4 单播与 IPv6 单播地址族下分别激活对等体并发布路由。接口级配置包括 在接口上使能 IS-IS IPv6 之外的 BGP 侧 `peer <ip> enable` 与 `network <ipv6-prefix>`（在 `ipv6-family unicast` 视图下）。验证命令为 相关状态与统计信息、BGP4+ 路由表 等，可分别查看 IPv6 对等体与 NLRI 属性。

---
### 14. BGP EVPN：Overlay 控制平面

#### 14.1 诞生背景与转控分离

传统 L2VPN（如 VPLS）依靠数据面广播泛洪学习远端 MAC 地址，广播占用带宽、不支持多活接入、收敛慢且难以负载均衡。EVPN（RFC 7432，RFC 8365 扩展至 NVO）引入 **MP-BGP 作为控制平面**，在 PE/VTEP 之间显式传递 MAC 与 IP 可达性，数据面仍由 MPLS 标签或 VXLAN 等隧道承担，实现转控分离，带来多活接入、PE 自动发现、环路避免、广播优化与 ECMP 等收益。

#### 14.2 协议标识与五类路由

EVPN NLRI 携带于 MP_REACH_NLRI/MP_UNREACH_NLRI 中，固定 **AFI = 25（L2VPN）、SAFI = 70（EVPN）**。常见五种路由类型：

| 类型 | 名称 | 作用 |
|---|---|---|
| Type 1 | Ethernet A-D Route | 别名、MAC 批量撤销、多活指示、ESI 标签通告 |
| Type 2 | MAC/IP Advertisement Route | MAC 地址学习通告、MAC/IP 绑定、MAC 移动性 |
| Type 3 | Inclusive Multicast Route | 组播隧道端点自动发现与组播类型发现 |
| Type 4 | Ethernet Segment Route | ES 成员自动发现 |
| Type 5 | IP Prefix Route | 通告 IP 前缀，支撑 L3VPN 与跨子网转发（草案阶段扩展） |

#### 14.3 典型应用

- **数据中心与园区 Overlay**：以 VXLAN 为数据面、BGP EVPN 为控制面（RFC 8365 NVO 方案），Spine-Leaf 构成 Underlay，业务由 VXLAN Overlay 承载，支持分布式网关与多活接入；
- **广域网**：EVPN 可与 MPLS、SR、VPLS/VPWS 等底层隧道或标签技术结合；
- **SD-WAN**：RR 与 CPE 之间部署 BGP EVPN，在控制面传播站点 Overlay VPN 路由、下一跳 TNP 及 IPSec 密钥信息，数据面采用 IPSec VPN 构建安全通道；控制通道常基于 DTLS 之上的 BGP 会话。

---
### 15. BGP-LS 与 SR Policy 扩展

#### 15.1 BGP-LS：拓扑信息上送控制器

BGP-LS（BGP Link State）在 BGP 基础上扩展链路状态 NLRI，把网络拓扑、节点、链路、前缀以及带宽、时延、SR 标签等信息汇总后统一上送控制器，用于路径计算与状态呈现。它汇总的数据源包括各 AS 的 IGP 信息、TWAMP 时延测量、TE 带宽信息与 SR 信息，使控制器无需逐一对接多种 南向 协议即可获得全局视图。

#### 15.2 BGP SR Policy：控制器下发路径

在 SR-MPLS / SRv6 架构中，主流路径下发方式有 BGP 扩展、PCEP 与 NETCONF/YANG 三种。RFC 9256 定义的 **BGP SR Policy 地址族（SAFI = 73）** 由控制器向头端节点下发 SR Policy（SID 组合），在头端创建带 Color 的 TE 隧道；业务路由携带对应的 **Color 扩展团体属性**，头端按「Color + Endpoint」匹配并迭代到相应 SR Policy 隧道。BGP SR Policy 的 NLRI 由 Distinguisher、Policy Color、Endpoint 构成，在路由表中形如 `[distinguisher][policycolor][endpoint]`。

与 PCEP（各厂家隧道模型不统一、交互更复杂）和 NETCONF/YANG（本质是配置下发、性能相对较差）相比，BGP 扩展方案在互通性与控制器集成上更具优势，成为大型企业承载网推荐的 SR Policy 下发方式。

---
### 16. 分层排障与典型故障

推荐按「TCP 可达性 → 对等体状态 → 路由表有效性 → 选路属性 → 策略与反射」逐层排查。

| 现象 | 排查方向 |
|---|---|
| 状态长期 Idle | 缺少到 Peer 地址的路由、源接口未指定、配置错误或 Start 事件未触发 |
| Connect / Active 反复 | 对端未运行 BGP、TCP 179 被阻断、GTSM TTL 范围不匹配、认证失败 |
| OpenSent / OpenConfirm 失败 | AS 号不匹配、Hold Time 或版本不兼容、Router ID 冲突、能力协商失败，结合 Notification 错误码定位 |
| Established 但无路由 | 本地 IP 路由表无对应前缀、network 掩码不匹配、import 策略过滤、EBGP 路由未发布或被水平分割限制、上下游未发布 Loopback |
| 路由存在但无效（无 `*`） | **Next_Hop 迭代不可达**，常因向 IBGP 传递时未配置 下一跳本地化 或 IGP 未发布外部互联段 |
| 有效但非最优（无 `>`） | 按第 9 章优选规则逐条比对，用 该前缀的 BGP 路由详情 查看 `not preferred for ...` 提示 |
| IBGP 路由传播不全 | 未全互联且未配置 RR，或 RR 的 Client/Non-Client 关系与 Cluster_ID 规划不当 |
| 策略不生效 | route-policy 末尾隐含 deny 未放行、节点「或」与条件「与」理解偏差、策略应用方向（import/export）错误、Community 或 AS_Path 正则不匹配 |
| 邻居频繁 Down | Hold Time 超时、链路抖动、CPU 过载、报文过大或攻击流量 |
| 主备切换收敛慢 | 未启用 Route-refresh 软复位、未规划备份 RR 或多集群冗余 |
