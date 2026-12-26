---
title: IS-IS
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, MPLS, IPv6, 拓扑]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/is-is.md"
---

### 1. 协议渊源与体系定位

#### 1.1 从 OSI 到 IP 承载网

IS-IS 最初是国际标准化组织为 OSI 参考模型的无连接网络服务（CLNS）所制定的动态路由协议，用于在 CLNP 网络中寻路。在 OSI 术语中，主机被称为终端系统（ES），转发节点被称为中间系统（IS），终端系统发现直连路由器的机制由 ES-IS 承担，与 IP 网络中的地址解析与邻居发现大致对应。CLNS 整体由 CLNP（类似 IP）、IS-IS（类似 OSPF）和 ES-IS 三部分构成。

TCP/IP 成为主流后，IETF 在 RFC 1195 中扩展 IS-IS 以支持 IP 路由，形成「集成 IS-IS」，使其同时服务于 CLNP 与 IP 网络。现代 IP 网络中部署的几乎都是集成 IS-IS。

#### 1.2 两个决定性的架构特征

**其一，报文直接封装在数据链路层帧中**。协议不依赖 IP 承载，设备身份来自 OSI 地址体系而非 IP 地址，因此邻居建立与链路状态交换与网络层协议解耦。这为同时支持 IPv4、IPv6 乃至其他网络层协议提供了天然基础。

**其二，可变信息以 TLV（Type-Length-Value）组织**。PDU 的整体框架固定，新增能力只需定义新 TLV 并在报文中携带，不必修改报文头或推出不兼容的新版本。IPv6 扩展、段路由、多拓扑、平滑重启、分片扩展等特性均以此方式叠加，使协议具备长期演进能力。

#### 1.3 与链路状态模型的共性

IS-IS 与 OSPF 同属链路状态 IGP：直连设备通过 Hello 发现彼此、建立邻接并泛洪链路状态信息，区域内每台设备持有相同的数据库并各自运行 SPF 计算最短路径树，因此区域内无环、拓扑变化触发式收敛。差异主要来自分层方式、标识体系、封装层次与扩展路径，这些差异决定了两者在规模与适用场景上的分野。

---
### 2. NSAP 与 NET 地址体系

#### 2.1 NSAP 的结构

NSAP（网络服务访问点）是 OSI 协议栈用于定位资源的地址，长度 8～20 字节，由初始域部分（IDP）与特定域部分（DSP）拼接而成：

| 组成部分 | 说明 |
|---|---|
| AFI（权威与格式标识） | 1 字节，由 ISO 规定地址分配机构与格式 |
| IDI（初始域标识） | 1～12 字节，标识域 |
| High Order DSP | 用于划分区域 |
| System ID | 在区域内唯一标识主机或路由器；**华为设备固定 6 字节** |
| SEL（NSAP 选择符） | 1 字节，指示上层服务类型 |

其中 **IDP 与 High Order DSP 共同构成区域地址（Area ID）**，既标识路由域又标识域内区域，作用相当于 OSPF 的区域编号；其余字段分别承担主机标识与服务选择职责。

#### 2.2 NET：设备自身的网络实体名称

NET（Network Entity Title）是 SEL 固定为 `00` 的特殊 NSAP，代表设备本身的网络层实体，用于路由计算。在 IP 网络中运行 IS-IS 只需配置 NET，设备即可从中解析出 Area ID 与 System ID。

- 每台运行 IS-IS 的设备**至少有一个 NET**，也可配置多个以支持区域平滑合并、分割与转换；
- 一个 IS-IS 进程下最多可配置 3 个区域地址，因此 NET 最多 3 个；**多个 NET 的 System ID 必须相同**；
- **System ID 在整个 IS-IS 路由域内必须唯一**，通常依据 Router ID 或 Loopback0 映射生成。

**派生示例**：Router ID `10.0.1.1`、区域号 `49.0001` → 各段补零为 `010.000.001.001` → 重新分组为 `0100.0000.1001` → NET = `49.0001.0100.0000.1001.00`。

**承载网规划惯例**（HCIE）：NET 建议采用 `aa.bbbb.cccc.dddd.00` 形式，由 Loopback0 映射，例如 `21.231.232.1` → `21.0231.0232.0001.00`；IS-IS 进程号建议与 BGP AS 号保持一致。

---
### 3. 两级分层与路由器角色

#### 3.1 三种级别

| 级别 | 邻接对象 | 维护的 LSDB | 在分层中的职责 |
|---|---|---|---|
| **Level-1** | 仅同一区域的 Level-1、Level-1-2 | 仅 Level-1 LSDB（本区域） | 区域内路由；经 Level-1-2 访问区域外 |
| **Level-2** | 同区域或不同区域的 Level-2、Level-1-2 | 仅 Level-2 LSDB（骨干） | 构成骨干网，负责区域间通信 |
| **Level-1-2** | 同时建立 Level-1 与 Level-2 邻接 | 两个独立 LSDB | 连接本区域与骨干，属骨干网组成部分 |

Level-1 路由器无法与 Level-2 路由器建立邻接，必须通过 Level-1-2 接入骨干。所有 Level-2 级别的路由器（含 Level-1-2 的 Level-2 部分）共同组成路由域的骨干网，且**Level-2 路由器必须在物理上连续**，以保证骨干连通。

华为设备缺省全局级别为 Level-1-2，接口缺省级别亦为 Level-1-2；两台 Level-1-2 设备互联时缺省会同时建立 Level-1 与 Level-2 两套邻接。可在接口上用 IS-IS 接口级别 限制只建立某一级邻接。运行中改变设备全局级别可能触发进程重启与邻接断连，建议在初始配置时一次确定。

#### 3.2 与 OSPF 区域模型的根本差异

| 对比维度 | IS-IS | OSPF |
|---|---|---|
| 设备与区域归属 | **一台设备整体属于一个区域** | 不同接口可属于不同区域 |
| 骨干定义 | 无固定 Area 0，由所有 Level-2 与 Level-1-2 构成 | 固定 Area 0，非骨干必须直连 |
| 区域边界位置 | 落在**链路**上（Level-2 邻接可跨 Area ID） | 落在**路由器**上（ABR） |
| 计算方式 | Level-1 与 Level-2 分别运行 SPF，各生成 SPT | 区域内 SPF，区域间经 Area 0 传递路由 |
| 调整灵活性 | 区域合并/拆分常只需调整链路级别与区域地址 | 改变区域归属涉及 ABR 接口与骨干拓扑 |

---
### 4. 网络类型与度量体系

#### 4.1 两种网络类型

IS-IS 依据接口数据链路层封装自动判定网络类型，仅支持两类：

- **Broadcast（广播）**：典型为 Ethernet，使用 LAN IIH，选举 DIS，组播地址为 `01-80-C2-00-00-14`（Level-1）与 `01-80-C2-00-00-15`（Level-2）；
- **P2P（点到点）**：典型为 PPP、HDLC，使用 P2P IIH，不选举 DIS，组播地址 `01-80-C2-00-00-15`。

NBMA 网络须配置子接口并把子接口类型指定为 P2P。还可用 将接口网络类型设为点到点 将以太网口模拟为 P2P，并配合忽略对端 IP 检查，使两端不同网段的接口也能建立邻接。大型承载网通常统一将互联接口设为 P2P，以加快收敛并规避 DIS 抢占。

#### 4.2 Cost 与 narrow / wide 编码

IS-IS 以链路 Cost 累加作为路径度量，越小越优。**缺省接口 Cost 为 10，与接口带宽无关**（与 OSPF 按带宽折算不同，但 IS-IS 也支持按带宽自动计算）。确定接口开销的优先级从高到低为：接口开销 > 全局开销 > 自动计算开销。

| 开销类型 | 接口 Cost 范围 | 使用的 TLV | 说明 |
|---|---|---|---|
| narrow（华为缺省） | 1～63 | TLV 128（IP Internal Reachability）、TLV 130（IP External Reachability）、TLV 2（IS Neighbors） | ISO 10589 原始定义，范围受限 |
| wide（RFC 3784） | 1～16777214（`maximum` 可设 16777215） | TLV 135（Extended IP Reachability，可携带 sub TLV）、TLV 22（IS Extended Neighbors） | 支持大型网络精细度量、流量工程与段路由 |

---
### 5. PDU 结构与 TLV 扩展

#### 5.1 报文组成与通用头部

IS-IS 报文称 PDU，由通用头部、专用头部与变长 TLV 字段三部分构成，直接封装于二层帧中。通用头部（8 字节）关键字段：

| 字段 | 说明 |
|---|---|
| Intradomain Routing Protocol Discriminator | 固定 `0x83`，标识域内路由协议 |
| Length Indicator | 通用头 + 专用头的总长度（字节） |
| Version/Protocol ID Extension | 固定 `0x01` |
| System ID Length | NET 中 System ID 字节数；**值为 0 表示 6 字节** |
| PDU Type | 5 bit，标识具体类型 |
| Version | 固定 `0x01` |
| Max.Areas | 1～254 表示允许的区域地址数；**0 表示最多 3 个** |

#### 5.2 四类 PDU 与类型值

| 类别 | 类型值 | 名称 | 功能 |
|---|---|---|---|
| IIH | 15 / 16 / 17 | L1 LAN IIH / L2 LAN IIH / P2P IIH | 建立与维持邻接 |
| LSP | 18 / 20 | L1 LSP / L2 LSP | 交换链路状态信息 |
| CSNP | 24 / 25 | L1 CSNP / L2 CSNP | 携带 LSDB 中全部 LSP 摘要 |
| PSNP | 26 / 27 | L1 PSNP / L2 PSNP | 携带部分 LSP 摘要，用于请求或确认 |

LAN IIH 携带 Priority（DIS 优先级，0～127）、LAN ID（DIS System ID + 伪节点 ID）；P2P IIH 携带 Local Circuit ID，无 Priority 与 LAN ID 字段。IIH 中还有 Source ID（System ID）与 Holding Time（邻居保持时间）。

#### 5.3 常见 TLV 一览

| TLV | 名称 | 出现位置 | 用途 |
|---|---|---|---|
| 1 | Area Addresses | IIH、LSP | 区域地址 |
| 2 / 22 | IS Neighbors / IS Extended Neighbors | LSP | 邻居 System ID（narrow / wide） |
| 6 / 7 | IS Neighbors (MAC / SNPA) | LAN IIH | LAN Hello 的邻居列表 |
| 8 | Padding | IIH | 填充 |
| 9 | LSP Entries | SNP | CSNP/PSNP 中的摘要条目 |
| 10 | Authentication Information | IIH、LSP、SNP | 认证信息 |
| 24 | IS Alias ID | LSP | 分片扩展中声明初始系统与虚拟系统关系 |
| 128 / 130 | IP Internal / External Reachability | LSP | narrow 下的区域内/外部 IP 前缀 |
| 129 | Protocols Supported | IIH、LSP | 支持的网络层协议（NLPID：IPv4 = 0xCC，IPv6 = 0x8E） |
| 135 | Extended IP Reachability | LSP | wide 下的 IP 前缀与扩展度量 |
| 211 | Restart TLV | IIH | GR 的 RR/RA/SA 位与 Remaining Time |
| 229 | Multi-Topology TLV | IIH、LSP 0 分片 | 多拓扑标识（MT ID） |
| 232 / 236 | IPv6 Reachability / IPv6 Interface Address | LSP / IIH | IPv6 前缀与接口地址 |

TLV 结构使报文整体框架稳定，协议扩展只需新增 TLV，这是 IS-IS 能够长期演进而不产生版本断裂的技术根基。

---
### 6. 邻接建立与 DIS/伪节点

#### 6.1 状态与三次握手

邻接状态为 Down、Initial、Up 三级：未收到 IIH 为 Down；收到 IIH 但对方邻接列表不含自己为 Initial；对方列表中出现自身 System ID 则升为 Up。

广播网与点到点网都采用三次交互确认双向连通：Down 状态发出邻居列表为空的 IIH → 对端置 Initial 并回送含发起方 System ID 的 IIH → 发起方升 Up 并回送含对端的 IIH → 对端升 Up。广播网还需要区域地址一致、Level 兼容、认证匹配等条件；点到点网早期 ISO 规范采用「收到 Hello 即宣布 Up」的两次握手，单向链路下易形成虚假邻接，华为设备默认改用三次握手。

#### 6.2 DIS 与伪节点

广播网中选举 DIS（指定中间系统）负责创建与更新**伪节点**。伪节点是模拟广播网段的虚拟节点，并非真实路由器，以 DIS 的 System ID 加非 0 电路 ID 标识；DIS 生成伪节点 LSP 描述该网段上连接的所有设备，从而保证广播网内 LSDB 同步。

- **Level-1 与 Level-2 分别选举 DIS**，可分别配置优先级（0～127，越大越优）；优先级相同取 **MAC 地址最大者**；
- 邻接建立后等待两个 Hello 间隔再进行 DIS 选举；
- **DIS 的 Hello 发送间隔是普通路由器的 1/3**，便于更快发现故障。

#### 6.3 DIS 与 OSPF DR 的区别

| 对比项 | IS-IS DIS | OSPF DR |
|---|---|---|
| 优先级为 0 | **仍参与选举** | 不参与选举 |
| 抢占性 | **可抢占**，新优设备当选会删除原伪节点并引发一轮 LSP 泛洪 | 非抢占，新设备不取代现 DR |
| 备份角色 | 无 BDR，靠快速 Hello 检测与重选 | 有 BDR 接管 |
| 邻接关系 | 同一网段同级别**所有路由器两两建邻接**，包括非 DIS 之间 | 仅 DR/BDR 与 DRother Full，DRother 间 2-way |

---
### 7. 链路状态数据库同步

#### 7.1 LSP 结构与标志位

LSP 分 Level-1 与 Level-2 两种，格式相同，由 Level-1-2 同时产生。关键字段：

| 字段 | 说明 |
|---|---|
| PDU Length | PDU 总长度 |
| Remaining Lifetime | 生存时间（秒），华为缺省 1200s；刷新周期 900s（15 分钟） |
| LSP ID | `System ID（6B） + 伪节点 ID（1B） + 分片号（1B）`；伪节点 ID 非 0 代表伪节点 LSP，分片号区分分片 |
| Sequence Number | 启动首个 LSP 为 1，此后每次更新递增，越大越新 |
| Checksum | 校验和 |
| ATT（Attachment，4 bit） | 由 Level-1-2 在其 **Level-1 LSP** 中置位，表明可到达其他区域；华为仅用 1 bit |
| OL（Overload，1 bit） | 过载标志：LSP 仍泛洪，但其他设备 SPF 计算不经过该节点；内存不足时自动置位，也可手工配置 |
| P（Partition Repair） | 区域分段修复能力位 |
| IS Type（2 bit） | 始发者类型：01 为 Level-1，11 为 Level-2 |

LSP 以 TLV 承载区域地址、接口地址、邻接信息及 IP 内部/外部可达前缀。**伪节点 LSP 只包含邻接信息，不含路由信息**。

#### 7.2 CSNP 与 PSNP 的分工

CSNP 列出本端 LSDB 中所有 LSP 摘要，用于判断两端是否一致；PSNP 仅列出部分 LSP 摘要，用于请求或确认。两者在不同网络类型中的使用方式明显不同：

| 网络类型 | CSNP | PSNP |
|---|---|---|
| 广播网 | **仅由 DIS 定期组播发送**（缺省周期 10s） | 新设备比对 CSNP 后向 DIS 请求缺失 LSP |
| 点到点网 | **仅在首次建立邻接时互发一次** | 既用于请求缺失 LSP，也用于收到 LSP 后的确认 |

#### 7.3 广播网同步步骤

1. 新加入设备通过 IIH 与广播域内路由器建立邻接；
2. 等待自身 LSP 刷新定时器超时，将 LSP 组播至 `01-80-C2-00-00-14`（L1）或 `01-80-C2-00-00-15`（L2），所有邻接均收到；
3. DIS 把该 LSP 收录进 LSDB，等待 CSNP 定时器超时后组播 CSNP；
4. 新设备比对 CSNP 与本地 LSDB，向 DIS 发送 PSNP 请求自己缺少的 LSP；
5. DIS 回应对应 LSP，完成同步。

#### 7.4 点到点网同步步骤

1. 双方建立邻接后立即互发 CSNP；
2. 发现缺失条目的设备发送 PSNP 索取相应 LSP；
3. 发送方发出 LSP 的同时启动重传定时器，等待对端以 PSNP 确认；
4. 若定时器超时仍未收到确认，则重发该 LSP；对端收到后以 PSNP 确认。

#### 7.5 LSP 触发与新旧判定

触发新 LSP 的事件包括：邻接 Up/Down、IS-IS 接口 Up/Down、引入的 IP 路由变化、区域间 IP 路由变化、接口 Metric 变更、周期性刷新（15 分钟）。

收到 LSP 多个实例时的判定顺序：序列号更大者更优；序列号相同则 Remaining Lifetime 为 0s 者最优（用于主动清除）；否则校验和更大者更优；无法比较出优劣则不处理。收到更优或本地没有的 LSP 时：广播网中收录并组播新 LSP；点到点网中收录后先以 PSNP 确认，再向除来源邻居以外的邻居扩散。

---
### 8. 路由计算、ATT 与路由渗透

#### 8.1 分级计算

- **Level-1** 仅基于 Level-1 LSDB 运行 SPF，得出本区域内拓扑与网段路由；区域外可达性依靠 Level-1-2 在 Level-1 LSP 中置 ATT 位后生成的缺省路由；
- **Level-2** 仅基于 Level-2 LSDB 运行 SPF，得出到达骨干及全网各区域（含 Level-1-2 注入的本区域网段）的路由；
- **Level-1-2** 维护两套数据库，分别计算区域内与区域间路由，并将本区域可达网段以 Level-2 LSP 注入骨干，同时向 Level-1 区域置 ATT 位。

#### 8.2 ATT 位与 Level-1 次优路径

缺省规则下，Level-1-2 若判断经 Level-2 可达更多区域，便在发布的 Level-1 LSP 中设置 ATT 位；Level-1 设备据此生成指向该 Level-1-2 的缺省路由。

问题在于：缺省路由只表达「可以出去」，并不包含区域外目的的真实开销。当 Level-1 到两台 Level-1-2 的内部开销相等时，可能选中全局代价更大的出口。例如经 R2 到某外部网段总代价为 30，经 R3 则为 40，但 Level-1 无法感知差异，存在选错路径的风险。

**路由渗透（Route Leaking）** 用于解决这一问题：由 Level-1-2 把必要的 Level-2 区域间路由按策略引入 Level-1，使 Level-1 获得明细路由后按真实总开销优选出口。实践中应配合 IP 前缀列表 过滤，只渗透确有需要的网段，避免末端区域数据库膨胀。

#### 8.3 等价路由与负载分担

IS-IS 支持多条等价路径的负载分担（`maximum load-balancing`），但转发随机性不利于精细流量管理；也可用 `nexthop ip-address weight value` 为下一跳指定权重（**value 越小优先级越高**），明确主备路径。

#### 8.4 次优路径的 Cost 推演

以典型分层拓扑为例：Level-1 设备 R1 分别经开销 10 的链路连接 R2 与 R3（两台均为 Level-1-2），R2 经开销 10 到 R4，R3 经开销 10 到 R5，R4 与 R5 之间链路开销 10；外部网段 `192.168.10.0/24` 挂在 R4 侧，`192.168.20.0/24` 挂在 R5 侧。

未配置路由渗透时，R2 与 R3 都在 Level-1 LSP 中置 ATT，R1 因此得到两条内部开销同为 10 的缺省路由。当 R1 访问 `192.168.20.0/24` 时，若选中经 R3 的缺省出口，实际总开销为 `10（R1→R3）+ 10（R3→R5）+ 10（R5→R4）+ 10（R4→网段）= 40`；而若经 R2 绕行 R4、R5，合理路径只需 `10 + 10 + 10 = 30`。R1 无法区分这两条出口，是因为 ATT 缺省只表达「可以经我到达其他区域」，不携带区域外目的的真实距离。

在 R2 上执行 按前缀策略把 Level-2 路由渗透进 Level-1 并只放行 `192.168.10.0/24`，在 R3 上对称放行 `192.168.20.0/24` 之后，R1 便能在自己的 Level-1 路由表中看到这两条明细，并按真实累计开销选出对应出口，次优路径随之消除。这个推演也解释了渗透必须配合前缀过滤的原因：若将全部 Level-2 路由无差别引入，Level-1 的数据库规模将失去分层设计的意义。

---
### 9. 缺省路由与过载控制

#### 9.1 缺省路由的三种调控方式

| 方式 | 配置位置 | 命令与效果 |
|---|---|---|
| 控制 ATT 置位 | Level-1-2 | 强制置位或抑制 ATT：置位使 L1 生成缺省，抑制则缩减 L1 路由表；仅对 Level-1-2 生效，因 ATT 只在 L1 LSP 中置位 |
| 忽略 ATT 影响 | Level-1 | 禁止因 ATT 生成缺省路由，适用于特定末端设备 |
| 主动发布缺省 | 任意合适设备 | 按条件主动发布缺省路由并可设置开销或 Tag；不指定级别时默认生成 Level-2 缺省；也可配置本设备不学习其他协议的缺省路由 |

#### 9.2 过载标志位（OL）

设置 OL 位的 LSP 仍会正常泛洪，但其他设备在做 SPF 计算时会避开该节点，即该设备不作为 transit 中转。内存不足时系统自动置位，也可通过 `set-overload` 手工设置并配合 `on-startup` 用于设备启动阶段或计划性维护引流。这一机制使运维人员能够在不中断邻接的前提下把流量从指定设备平滑迁走，但维护结束后必须确认过载位已清除，否则会造成长期绕行。

---
### 10. 认证体系

#### 10.1 按保护对象分类

| 类型 | 配置视图 | 保护报文 | 一致性要求 |
|---|---|---|---|
| 接口认证 | 接口视图 | Level-1 与 Level-2 的 Hello（IIH） | 直连两端接口口令一致 |
| 区域认证 | IS-IS 进程视图 | Level-1 的 CSNP、PSNP、LSP | 区域内所有 Level-1 路由器一致 |
| 路由域认证 | IS-IS 进程视图 | Level-2 的 CSNP、PSNP、LSP | 域内所有 Level-2 与 Level-1-2 一致 |

#### 10.2 认证算法与迁移策略

支持简单明文（simple）、MD5（HMAC-MD5）、随时间轮换的密钥链（keychain）以及 HMAC-SHA256。区域与路由域认证还可对 SNP 与 LSP 分别控制发送与接收检查：仅控制 SNP 发送方向 表示产生的 LSP/SNP 均带认证、只检查收到的 LSP；`snp-packet authentication-avoid` 表示只对 LSP 封装与检查；`all-send-only` 表示只发送带认证的报文而不检查接收。接口认证支持 `send-only`（仅发送带认证的 Hello，不校验接收），便于在业务不中断的前提下分批升级口令。认证不匹配会在 IS-IS 错误统计 中体现为 Bad Authentication 计数增长。

---
### 11. 快速收敛与高可靠机制

#### 11.1 计算与扩散加速

| 机制 | 原理 |
|---|---|
| **I-SPF（增量 SPF）** | 除首次全量计算外，拓扑变化后只对受影响节点重新计算，生成的最短路径树与全量算法结果一致，大幅降低 CPU 占用 |
| **PRC（部分路由计算）** | 与 I-SPF 配合：I-SPF 后若 SPT 变化，PRC 仅处理变化节点上的叶子；若 SPT 未变（如新增接口网段），PRC 只更新变化的叶子 |
| **智能定时器** | SPF 计算、LSP 生成与接收采用指数退避，少量变化快速响应、频繁震荡自动抑制 |
| **LSP 快速扩散（flash-flood）** | 收到较新 LSP 后，在路由计算之前先立即扩散指定数量（缺省每接口 5 个）的 LSP，加快全网数据库同步；可设最大扩散间隔 |
| **Auto FRR** | 基于 LFA 预计算备份下一跳，主链路故障时快速切换 |
| **BFD 联动** | 毫秒级链路故障检测，加速邻接失效感知 |

#### 11.2 IS-IS GR（平滑重启，RFC 3847）

**问题背景**：设备主备倒换或协议重启后，初始 Hello 不含邻居列表，邻居按两次握手逻辑检查会判定邻接断开并泛洪新 LSP，触发全网重算，导致业务中断甚至短暂环路。

**核心机制**：在 IIH 中引入 **211 号 TLV（Restart TLV）**，包含 RR（重启请求，声明正在重启并请求邻居保留邻接、返回 CSNP）、RA（重启应答，邻居确认并携带 Remaining Time）、SA（抑制发布邻接关系，用于 Starting 场景避免路由黑洞）三个比特位；同时维护三个定时器：T1 每接口维护（Level-1-2 广播口每级各一），等待 Helper 的 RA 应答与 CSNP；T2 每级 LSDB 各维护一个；T3 系统级维护，初值 65535s，收到 RA 后置为各 IIH Remaining Time 的最小者（缺省 GR T3 为 300s）。

**Restarting（主备倒换/重启进程，FIB 保持不变）**：Restarter 启动 T1/T2/T3 并发送 RR=1 的 IIH；Helper 维持邻接、刷新 Holdtime、回送 RA=1 的 IIH 并发送 CSNP 与 LSP；Restarter 更新 FIB 并取消定时器。

**Starting（设备重启，FIB 不保留）**：发送 SA=1 的 IIH 请求邻居抑制与自己的邻接广播，避免旧 LSP 引发黑洞；同步 LSDB 后更新 FIB、重建邻接。若 Helper 不支持 GR，会忽略 Restart TLV 并按正常流程重置邻接。

**配套注意事项**：开启 GR 后邻居 Holdtime 若小于 60s 会被自动提升到 60s，导致非 GR 期间真实故障感知变慢，可用 `graceful-restart no-impact-holdtime` 保持原值；`graceful-restart suppress-sa` 用于抑制重启 TLV 的 SA 位，规避重启时旧 LSP 序列号较新引发的暂时黑洞；建议 T3 > T2，否则 GR 可能失败。

#### 11.3 GR 交互时序推演

以双主控设备 R1 发生主备倒换、邻居 R2 作为 Helper 为例，Restarting 过程可按以下时序理解：

1. R1 倒换后 FIB 保持不变，在各接口启动 T1、T2、T3，并发送 RR=1、RA=0、SA=0 的 IIH；
2. R2 收到后不重置邻接，而是刷新 Holdtime，回送 RR=0、RA=1 的 IIH（Remaining Time 取到 Holdtime 超时的剩余秒数），并把 CSNP 与全部 LSP 发给 R1；
3. R1 用收到的 Remaining Time 与目标值比较后更新 T3，在收到确认与 CSNP 的接口上取消 T1；若某接口 T1 反复超时，则持续重发带 Restart TLV 的 IIH，超过阈值即判定 GR 失败；
4. R1 完成 LSDB 同步后更新 FIB，逐级取消 T2、T3，恢复正常邻接与转发状态。

Starting 场景的差异在于设备重启后不保留 FIB，因此 R1 发送 SA=1 的 IIH，请求邻居在自身发布新 LSP 前暂不把与它的邻接关系广播出去，避免其他设备依据旧 LSP 把流量引向尚未恢复的 R1。理解这一时序有助于定位「GR 期间邻居仍重置」或「GR 完成后短暂黑洞」两类问题：前者多因 Helper 未启用 GR 能力或 T1 超时，后者常与 SA 位抑制不足或旧 LSP 序列号未及时刷新有关。

---
### 12. LSP 分片扩展与多进程多实例

#### 12.1 LSP 分片扩展

LSP ID 中分片号仅 1 字节，一个系统 ID 最多产生 256 个 LSP 分片。路由规模超出时，可为实际设备（初始系统）配置**虚拟系统（附加系统 ID）**，每个虚拟系统再提供 256 个扩展分片；最多配置 50 个虚拟系统，使单进程容量达到 13056 个分片。24 号 TLV（IS Alias ID）用于在初始系统与虚拟系统的 LSP 零分片中声明归属关系，附加系统 ID 与系统 ID 都必须在路由域内唯一。

| 模式 | 虚拟系统是否参与 SPF | 适用场景与要求 |
|---|---|---|
| Mode-1（缺省） | **参与**，在网络中表现为与初始系统直连的真实路由器 | 兼容不支持分片扩展的老设备；初始系统指向虚拟系统的 Metric 为 0，虚拟系统指向初始系统为最大值减 1，确保虚拟系统成为下游 |
| Mode-2 | **不参与**，所有路由器依据 24 号 TLV 识别虚拟系统 LSP 实际属于初始系统 | 要求全网设备均支持分片扩展 |

使能 `lsp-fragments-extend` 并配置 `virtual-system` 后，需 `reset isis all` 重启进程使虚拟系统 ID 生效。

#### 12.2 多进程与多实例

一台设备可运行多个 IS-IS 进程，每个进程关联一组接口，协议操作彼此独立、**共用全局路由表**；创建进程时绑定 VPN 实例则形成多实例，使用对应 VPN 的独立路由表，实现协议路由表隔离。

---
### 13. IS-IS for IPv6 与多拓扑

#### 13.1 IPv6 支持是 TLV 扩展而非新协议

IS-IS(IPv6) 并非新协议或新版本，仅在原有框架上做简单扩展，IPv4 与 IPv6 路由器之间仍可互通。扩展内容为：在 129 号 TLV（Protocols Supported）中新增 IPv6 的 NLPID（0x8E，IPv4 为 0xCC），发布 IPv6 路由时必须携带；新增 IPv6 Reachability（232）与 IPv6 Interface Address（236）两类 TLV 宣告 IPv6 前缀与接口地址。

#### 13.2 单拓扑局限与多拓扑（MT）

缺省时 IPv4 与 IPv6 混合拓扑被视为一张集成拓扑，两者算出相同的最短路径树。当网络中存在仅支持单协议栈的设备或链路时，双栈路由器仍可能把 IPv6 报文转发给不支持 IPv6 的中间节点导致丢弃，同样的问题也存在于 IPv4；此外单拓扑不适合拓扑分离，也无法用 IPv4 区域连接不同 IPv6 区域解决孤岛问题。

多拓扑特性让一个 IS-IS 域内运行多个独立的 IP 拓扑（如 IPv4 与 IPv6），按链路支持的协议分别建立拓扑并各自运行 SPF，实现相互屏蔽。核心是 **229 号 TLV（Multi-Topology TLV）**，仅出现在 IIH 与 LSP 的 0 分片中，含 O（Overload）、A（Attach）与 12 bit 的 MT ID 字段：**MT ID = 0 用于标准 IPv4 拓扑，MT ID = 2 预留给 IPv6 拓扑**；配套还有多拓扑中间系统 TLV、多拓扑可达 IPv4/IPv6 前缀 TLV。

配置上，使能独立 IPv6 拓扑 启用独立 IPv6 拓扑，链路可分别属于不同拓扑；使能标准集成拓扑（缺省）为集成拓扑，要求全网链路拓扑模式一致。接口下再用 在接口上使能 IS-IS IPv6 与 IS-IS IPv6 接口开销 设定 IPv6 使能与开销。

---
### 14. 分层排障与典型故障

按「接口与 NET → 邻接 → 数据库 → 路由与缺省 → 错误统计」顺序逐层排查。

| 现象 | 主要排查方向 |
|---|---|
| 邻接无法建立 | NET 区域地址不一致（L1）、System ID 冲突、Level 或接口 Level 不兼容、认证不匹配、网络类型不一致、链路不通 |
| 邻接频繁震荡 | 链路质量差、Holding Time 过短、CPU 过载导致 Hello 延迟、认证口令不一致、GR 调整 Holdtime 后故障感知变慢 |
| Level-1 无法访问区域外 | Level-1-2 未置 ATT（抑制 ATT 置位）、Level-1 配置 禁止因 ATT 生成缺省路由、Level-2 骨干不连续 |
| Level-1 出口次优 | 仅依赖 ATT 缺省路由，需按需配置路由渗透并过滤 |
| 流量绕开某设备 | 手工或内存不足触发 OL 过载位，SPF 跳过该节点 |
| DIS 频繁变化 | 广播网中更高优先级设备加入触发抢占，或 DIS Hello 异常 |
| 路由表异常膨胀 | 区域划分过大、路由渗透未过滤、wide/narrow 与汇总策略不匹配 |
| 主备倒换中断 | 未启用 GR、Helper 不支持、T3 ≤ T2 导致 GR 失败 |
| 认证错误计数增长 | 两端 simple/md5/keychain 类型或口令不一致，检查 IS-IS 错误统计 中 Bad Authentication |

---
### 15. 与 OSPF 的对比及承载网选型

#### 15.1 协议机制对照

| 维度 | IS-IS | OSPF |
|---|---|---|
| 出身 | ISO CLNS，RFC 1195 扩展支持 IP | IETF 为 TCP/IP 原生设计 |
| 封装 | 数据链路层（协议鉴别符 0x83） | IP 层（协议号 89） |
| 地址与身份 | NET（区域地址 + 6B System ID），设备整体属一区域 | 32 位 Router ID，接口可分属多区域 |
| 分层 | Level-1 / Level-2 / Level-1-2，L2 + L1-2 构成骨干 | Area 0 骨干 + 星型非骨干，ABR 连接 |
| 区域边界 | 链路上 | 路由器上 |
| 网络类型 | Broadcast、P2P | Broadcast、NBMA、P2P、P2MP |
| 报文 | IIH、LSP、CSNP、PSNP | Hello、DD、LSR、LSU、LSAck |
| 信息载体 | LSP + TLV，扩展性强 | 多种 LSA 类型 |
| MA 代表 | DIS（可抢占、优先级 0 参选、全互联邻接） | DR/BDR（非抢占、优先级 0 不参选） |
| 缺省 Cost | 10，与带宽无关；narrow/wide 两档 | `100M ÷ 带宽`；参考带宽可配 |
| 快速收敛 | I-SPF + PRC + 智能定时器 + 快速扩散 + Auto FRR + BFD | PRC + 智能定时器 + IP FRR + BFD |
| 高可靠 | GR（211 Restart TLV、T1/T2/T3） | GR（Grace-LSA/Type9）、NSR |
| IPv6 | TLV 扩展，原协议互通 | 需独立 OSPFv3 |

#### 15.2 承载网 IGP 选型（HCIE 广域承载）

| 维度 | IS-IS | OSPF | 说明 |
|---|---|---|---|
| 网络规模 | 大 | 较小 | 部分设备单区域/单 Level 下，IS-IS 极限规格约 4K，OSPF 约 2K |
| IPv6 支持 | TLV 扩展，无需另部署协议 | 需单独 OSPFv3 | 双栈时 OSPF 需维护 v2/v3 两套邻居，报文交互多 |
| SR-MPLS | 支持，功能完善 | 支持，功能基本完善 | — |
| SRv6 | 标准化进程领先 | 相对滞后，并非所有厂商支持 | — |

**结论**：大型企业广域承载网优先选用 IS-IS 作为 IGP，典型部署为「全网一个进程、端到端 Level-2」；IGP 仅发布互联接口与管理地址，业务路由交由 BGP。进程号建议与 BGP AS 号一致，NET 由 Loopback0 映射，互联接口统一设为 P2P。Metric 规划原则为：接入层链路优于汇聚层、汇聚层优于核心层；DC 间链路优于分支到 DC 链路；独立 RR 到核心 P 设备的 Metric 设最大（RR 只反射路由不转发数据）。

---
### 16. 典型应用与规划建议

1. **运营商与大型企业广域承载网**：单进程端到端 Level-2 简化骨干，配合层次化 Cost、BFD、FRR 与 GR 实现高可靠；IGP 与 BGP 职责分离。
2. **SR-MPLS / SRv6 骨干**：依赖 IS-IS 的 TLV 扩展发布段标识与拓扑信息，是承载网 IGP 的主流选择。
3. **IPv4/IPv6 双栈演进**：通过 129 号 TLV 的 NLPID 与 232/236 号 TLV 支持 IPv6；对拓扑分离要求高的场景启用多拓扑（MT ID 0/2），避免单栈节点引发丢包。
4. **大型数据中心与园区核心**：需要大容量单域与层次化流量规划时可采用 IS-IS；中小园区或控制器耦合紧密的 Underlay 场景通常选用 OSPF 或 eBGP 更简便。

**关键规划纪律**：Level-2 骨干必须物理连续；按角色显式设定全局与接口 Level；NET 的区域地址与 System ID 统一规划且全域唯一；出口次优风险通过路由渗透加前缀过滤治理；DIS 抢占与伪节点重建需纳入广播网稳定性评估；大规模或承载段路由场景启用 wide 度量并提前设计；GR、OL 位、分片扩展模式都要结合全网设备能力与维护流程统筹。

#### 16.1 承载网 IGP 规划示例

一家企业构建跨多地的广域承载网，核心与汇聚层共数十台 P/PE 设备，计划承载 MPLS 与 SRv6 业务，并运行 BGP 传递业务路由。可采用的 IGP 规划要点如下：

- **进程与级别**：全网运行单一 IS-IS 进程（进程号与 BGP AS 号一致），端到端部署 Level-2，避免分级区域带来的出口次优与渗透复杂度；
- **NET 规划**：以各设备 Loopback0 映射为 `aa.bbbb.cccc.dddd.00`，保证区域地址统一、系统 ID 全域唯一，便于按 IP 反查设备；
- **接口类型**：所有互联接口设为 P2P，关闭广播网 DIS 选举，缩短邻接建立与拓扑变化收敛时间；
- **度量层次**：接入层 Metric 优于汇聚层、汇聚层优于核心层；DC 间链路优于分支机构到 DC 的广域链路；若部署独立 RR，则把 RR 到核心 P 设备的 Metric 设为最大，因为 RR 只负责反射路由而不转发数据；
- **IGP 与 BGP 职责分工**：IGP 只发布互联接口地址与设备管理地址，保证全网 Loopback 与链路地址可达；业务网段、VPN 路由与策略全部交由 BGP 承载，从而把 IGP 的 LSDB 规模控制在稳定范围；
- **可靠性配套**：启用 BFD 与 Auto FRR 实现毫秒级故障感知与备份切换，双主控设备启用 GR 并配置不影响 Holdtime 的选项。

这一规划把 IS-IS 的容量优势与分层 Metric 的可控性结合起来，也是 HCIE 广域承载方案中推荐的基本范式。
