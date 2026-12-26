---
title: IS-IS-IPv6
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, IS-IS, IPv6, 拓扑]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/is-is-ipv6.md"
---

### 1. 协议定位：扩展而非新协议

#### 1.1 设计取向

IS-IS 最初面向 OSI 网络设计，其报文采用「通用头 + 特定头 + 变长 TLV」的组织方式。这种结构天生具备良好的可扩展性：要支持新的网络层协议或承载新的信息，只需增加新的 TLV 或 NLPID，而不必推翻既有报文格式与邻接、泛洪、SPF 机制。因此，IS-IS 对 IPv6 的支持并不是另起炉灶定义一个「IS-ISv2」，而是在集成 IS-IS 上新增少量 TLV 与一个网络层协议标识符，原有设备通过软件升级即可平滑互通。

这与 OSPF 的演进路线形成鲜明对照：OSPFv3 是重构出的独立协议，与 OSPFv2 不兼容；IS-IS(IPv6) 则是同一协议的扩展集，IPv4 与 IPv6 可以在同一个 IS-IS 进程、同一套 Level-1/Level-2 层次与同一组 NET 地址体系下共存。

#### 1.2 新增的三类扩展要素

| 扩展要素 | 编号 | 作用 |
|---|---|---|
| IPv6 NLPID | 142（`0x8E`） | 在 129 号 TLV 中声明本设备支持 IPv6 网络层协议；IPv4 对应 204（`0xCC`） |
| IPv6 Interface Address TLV | 232（`0xE8`） | 在 Hello PDU（IIH）中携带接口的 IPv6 地址 |
| IPv6 Reachability TLV | 236（`0xEC`） | 在 LSP 中通告 IPv6 可达前缀与度量、标志位 |

---
### 2. TLV 与 NLPID 细节

#### 2.1 129 号 TLV 与 NLPID 142

129 号 TLV（Protocol Supported）列出设备支持的网络层协议，每个 NLPID 占 1 字节。要使 IS-IS 发布 IPv6 路由，设备必须在向外发送的报文里携带 NLPID = 142；否则对端不会为其计算 IPv6 前缀。由于 NLPID 位于 TLV 列表内，同一份 Hello 或 LSP 可以同时声明支持 IPv4 与 IPv6，实现双栈宣告。

#### 2.2 TLV 232：接口 IPv6 地址

232 号 TLV 的 Value 部分为一个 128 位 IPv6 地址，用于 IIH 报文。它让邻居获知发送接口使用的 IPv6 地址，从而确定链路本地可达性与下一跳。由于该 TLV 只出现在 Hello 中，前缀可达性仍由 LSP 中的 236 号 TLV 负责发布。

#### 2.3 TLV 236：IPv6 可达性

236 号 TLV 承载 IPv6 前缀及路径属性，关键字段包括：

| 字段 | 长度 | 含义 |
|---|---|---|
| Metric | 32 bit | 到达该前缀的开销，支持 wide 度量体系下的大范围取值 |
| U（Up/Down） | 1 bit | 标识该前缀是否由较高 Level 泄露/通告下来，用于防环 |
| X（External Origin） | 1 bit | 标识前缀来自其他路由协议的重发布 |
| S（Sub-TLV Present） | 1 bit | 置位时后面附带子 TLV，可扩展 TE 等属性 |
| R | 5 bit | 保留 |
| Prefix Length | 8 bit | IPv6 前缀长度 |
| Prefix | 变长 | IPv6 地址前缀 |
| Sub-TLV Length / Sub-TLV | 可选 | 仅当 S=1 时存在 |

U 位在 Level-1/Level-2 路由渗透与多级组网中承担防环职责；X 位帮助区分内部前缀与外部引入前缀，便于策略匹配。

---
### 3. 单拓扑的缺陷与多拓扑（MT）机制

#### 3.1 为什么单拓扑不够用

缺省状态下，IS-IS 把 IPv4 与 IPv6 的混合拓扑视作单一集成拓扑，对两种协议栈计算出一棵完全相同的最短路径树。这在双栈设备与链路全覆盖时没有问题，但在真实演进过程中会暴露三类硬伤：

1. **流量黑洞**：网络中存在仅支持 IPv4 的路由器或链路时，双栈源节点无法感知这一差异，仍按同一棵最短路径树把 IPv6 报文转发给不支持 IPv6 的中间节点，导致报文被丢弃；反向亦成立。
2. **拓扑绑定**：所有接口必须同时运行 IS-IS(IPv4) 与 IS-IS(IPv6)，无法按协议栈分别规划路径和开销，部署缺乏弹性。
3. **无法穿越孤岛**：不能用纯 IPv4 区域去连接分离的 IPv6 区域，也无法借 IPv4 网络承载 IPv6 过渡流量。

#### 3.2 多拓扑的工作原理

IS-IS 多拓扑（Multi-Topology，MT）允许在同一个自治域内维护多棵相互独立的逻辑拓扑，例如标准 IPv4 拓扑（MT ID = 0）与 IPv6 拓扑（MT ID = 2）。各拓扑基于本拓扑内可用的链路与邻居分别运行 SPF 计算，彼此屏蔽不支持该协议栈的节点与链路。

实现过程分两步：先通过 IIH 与 LSP 中的多拓扑 TLV 交互接口所属拓扑信息，建立独立的拓扑视图；再在每张拓扑上各自执行 SPF，生成独立的 IPv4 与 IPv6 路由表。这样即使 IPv4 与 IPv6 经过的物理链路不同、开销不同，也能各自选出最优路径。

#### 3.3 229 号多拓扑 TLV 及相关 TLV

229 号 TLV（Multi-Topology）仅出现在 IIH 报文和 LSP 的 0 分片中，用于声明接口所属的拓扑集合。其字段包括 O（Overload 超载位）、A（Attach 附着位）、R（保留）以及 12 位的 MT ID。其中 **MT ID = 0 预留给标准 IPv4 拓扑，MT ID = 2 预留给 IPv6 拓扑**；一个 TLV 可携带多个 MT ID，表示该接口同时属于多个拓扑。

与多拓扑配套的还有多拓扑中间系统 TLV（MT-ISN，222）、多拓扑可达 IPv4 前缀 TLV（235）与多拓扑可达 IPv6 前缀 TLV（237）。华为设备当前主要配置与讲解 229 号 TLV，用于在 IIH 与 LSP 0 分片中传播拓扑归属，从而驱动分离的 SPF 计算。

---
### 4. 与集成 IS-IS 共有机制的继承关系

IS-IS(IPv6) 完整继承集成 IS-IS 的全部基础机制，不因地址族扩展而改变：

| 机制 | 继承内容 |
|---|---|
| 地址体系 | NSAP/NET 与 6 字节 System ID、区域地址仍用于标识节点与区域，IPv6 前缀不改变 NET 格式 |
| 层次结构 | Level-1 区域内、Level-2 骨干、Level-1-2 边界；L2 骨干须物理连续，区域边界落在链路上 |
| 邻接与 DIS | 三次握手建邻；广播网选举 DIS（可抢占、优先级 0 仍参选），以伪节点描述多路访问链路 |
| 数据库同步 | LSP/CSNP/PSNP 交互，广播网仅 DIS 周期发送 CSNP，P2P 链路按需同步；LSP 新旧按序列号、校验和、剩余寿命判决 |
| 路由计算 | 基于 SPF 的拓扑计算与前缀挂载；支持等价负载分担、路由渗透与过载位（OL） |
| 可靠性 | I-SPF、PRC、智能定时器、LSP 快速扩散、Auto FRR、GR（211 号 Restart TLV 与 T1/T2/T3）、分片扩展 |
| 安全 | 接口、区域、路由域三级认证，以及 IPv6 环境下可配合 IPSec 保护 |

需要注意，IS-IS 邻居关系的建立本身不依赖 IP 地址，而是基于 CLNP/网络层协议与 NET 交互，因此引入 IPv6 不会改变邻居状态机；变化仅体现在 IIH 与 LSP 携带的 TLV 内容以及 SPF 拓扑的划分上。

---
### 5. 单拓扑与多拓扑的选型对照

| 场景 | 推荐模式 | 理由 |
|---|---|---|
| 全网双栈设备、链路完全对齐 | standard（集成拓扑） | 维护一套拓扑与 SPF，开销最小，配置简单 |
| IPv4/IPv6 链路覆盖不同或存在单点协议栈设备 | topology ipv6 | 独立拓扑计算，避免把 IPv6 流量引向不支持 IPv6 的节点 |
| 需要 IPv4 与 IPv6 流量分担或走不同路径 | topology ipv6 | 可为两套拓扑分别设定接口 Cost，实现路径分离 |
| 用 IPv4 骨干连接 IPv6 孤岛 | topology ipv6 配合隧道/过渡 | 单拓扑无法解决，多拓扑提供逻辑隔离基础 |
| 现网升级、设备能力参差 | 先 standard 验证再切 ipv6 | 逐步演进，减少一次性改造风险 |

华为 VRP 中使能 IS-IS IPv6 时**缺省采用 standard 集成拓扑模式**，即集成拓扑；若选择 `ipv6`，网络中所有相关设备须保持一致的多拓扑配置，并确认接口分别加入到正确的拓扑中。

---
### 6. 分层排障

| 故障现象 | 常见原因 | 排查思路 |
|---|---|---|
| IPv4 邻接正常但无 IPv6 路由 | 未配置 NLPID 142；接口未 在接口上使能 IS-IS IPv6；未发布 IPv6 前缀 | 检查 LSP 中是否含 129/232/236 号 TLV，核对 IS-IS 接口信息 |
| IPv6 路由下一跳不可达 | 邻居接口的 IPv6 地址未通过 232 号 TLV 传播，或链路本地地址配置异常 | 核对 IIH 中的 232 号 TLV 与接口 IPv6 配置 |
| 双栈设备出现 IPv6 丢包 | 使用 standard 集成拓扑，路径经过不支持 IPv6 的中间节点 | 切换为独立 IPv6 拓扑模式并确认全网 MT 配置一致 |
| 多拓扑切换后路由震荡 | 部分设备 MT ID 配置不一致，或 LSP 0 分片未携带 229 号 TLV | 逐跳核对 IS-IS LSDB 中的 MT ID 与拓扑归属 |
| Cost 调整未生效 | 修改的是 IPv4 Cost 而非 IS-IS IPv6 接口开销；开销类型 narrow/wide 不匹配 | 分别检查两套 Cost 与全局 开销类型 |
| IPv6 前缀被误判为外部路由 | 236 号 TLV 的 X 位置位，来源为 import-route | 检查重发布策略与前缀过滤 |
