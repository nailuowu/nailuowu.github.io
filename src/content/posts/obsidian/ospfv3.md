---
title: OSPFv3
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, IPv6, 拓扑]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/ospfv3.md"
---

### 1. 协议定位与设计动因

#### 1.1 为什么要另立 OSPFv3

OSPFv2 的报文、邻居标识与 LSA 内容都与 IPv4 子网紧密绑定：接口地址参与邻居识别，Router LSA 与 Network LSA 直接携带 IP 前缀与掩码，数据库同步也依赖 IPv4 源地址。进入 IPv6 时代后，一条链路可以同时承载多个 IPv6 前缀，同一链路上的两台设备即使前缀不同也能基于链路本地地址直接通信，这种「链路与前缀解耦」的事实使 OSPFv2 的原有模型不再适用。IETF 因此重新设计了 OSPF 第 3 版，其核心目标是让路由协议本身独立于具体网络层协议，把「拓扑描述」与「地址前缀发布」彻底分开。

需要明确的是，OSPFv3 与 OSPFv2 是**互不兼容的两个协议**：虽然同属链路状态 IGP、同样承载于 IP 协议号 89、同样采用 Hello/DD/LSR/LSU/LSAck 五种报文，但报文头结构、LSA 格式、邻居标识与地址语义均已重构，两者不能直接建立邻接关系。

#### 1.2 继承与重构的边界

| 维度 | 继承 OSPFv2 的部分 | 重构或新增的部分 |
|---|---|---|
| 基本机制 | 区域划分、IR/BR/ABR/ASBR 角色、Cost 度量、五种报文、邻居状态机、DR/BDR 选举、LSA 泛洪与 SPF 两阶段计算 | 运行基础由「网段」改为「链路」 |
| 网络类型 | Broadcast、NBMA、P2P、P2MP | 支持单链路上多实例（Instance ID） |
| 区域特性 | Stub/Totally Stub/NSSA、虚连接、多进程 | 报文与 LSA 中剥离 IPv6 地址语义 |
| 标识与寻址 | 32 位 Router ID（点分十进制） | 邻居仅由 Router ID 标识；报文以链路本地地址为源、下一跳 |
| 安全 | — | 报文头取消认证字段，改由 IPSec 或 AT 认证尾部实现 |
| 地址承载 | 由 Router/Network LSA 附带网段 | 新增 Link-LSA 与 Intra-Area-Prefix-LSA 专门承载前缀 |

---
### 2. 运行基础：链路、实例与标识体系

#### 2.1 基于链路而非网段

IPv6 的链路本地地址 `FE80::/10` 自动存在于每个使能 IPv6 的接口上，同一链路上的节点无需共享全球单播前缀即可通信。OSPFv3 充分利用这一性质：只要两台路由器接口处于同一直连链路，即可建立邻居关系，链路两端配置的 IPv6 前缀可以完全不同。因此讨论 OSPFv3 时使用「链路（Link）」与「前缀（Prefix）」两个彼此独立的术语，而非 OSPFv2 中的「网络」与「子网」。

这一改变带来的直接收益是：拓扑变化与地址规划变化可以分离处理。接口更换 IPv6 前缀时，只需要更新承载前缀的 LSA，不必重新描述拓扑或触发完整 SPF 计算。

#### 2.2 单链路多实例

OSPFv3 报文头新增 1 字节 **Instance ID**（0～255）。一个物理接口可以绑定多个 OSPFv3 实例，每个实例独立维护邻居与 LSDB，仅接收并处理 Instance ID 相同的报文，不匹配的报文直接丢弃。这样同一条链路可以被不同租户、不同业务平面或不同进程复用而互不干扰，是 OSPFv3 相对 OSPFv2 的重要扩展能力。

#### 2.3 Router ID 与链路本地地址的分工

- **Router ID**：32 位无符号整数，以点分十进制表示，在自治系统内唯一标识一台设备，与 IPv6 地址无任何换算关系。OSPFv3 **要求必须手工指定 Router ID**，否则进程无法运行；这与 OSPFv2 可由 Loopback 或物理接口 IP 自动推导不同。邻居表中的邻接关系也只以 Router ID 标识，不再使用接口 IP。
- **链路本地地址**：除虚连接外，OSPFv3 在所有接口上以关联接口的 `FE80::/10` 地址作为协议报文源地址，并以对端链路本地地址作为路由下一跳。其好处是协议运行不依赖全球单播地址是否已规划或配置；虚连接因跨越非直连链路，必须使用全球单播地址或站点本地地址作为源地址。链路本地地址的具体取值只在 Link-LSA 中通告。

---
### 3. 报文体系与邻接建立

#### 3.1 报文封装与通用头

OSPFv3 直接封装在 IPv6 报文中，Next Header 为 89；普通邻居使用组播地址 `FF02::5`（AllSPFRouters），DR/BDR 使用 `FF02::6`（AllDRouters）。五种报文功能与 OSPFv2 一致：Hello 发现与维持邻居、DD 交互数据库摘要、LSR 请求缺失 LSA、LSU 携带完整 LSA、LSAck 显式确认。

通用报文头长度 16 字节，字段依次为：Version（恒为 3）、Type（1～5）、Packet Length、Router ID、Area ID、Checksum（IPv6 标准 16 位校验和）、Instance ID、Reserved（必须为 0）。与 OSPFv2 相比，头部删除了 Auth Type 与 Authentication 字段，新增 Instance ID。

#### 3.2 Hello 报文的关键差异

Hello 报文携带 Rtr Pri（DR 优先级，默认 1，0 表示不参选）、Options（3 字节）、HelloInterval、RouterDeadInterval、Designated Router ID 与 Backup Designated Router ID。**不再携带 Network Mask 字段**，网络掩码一致性检查随之取消；邻居建立的核心约束变为 Area ID、Hello/Dead 定时器、Instance ID、Options 中相关标志位（如 E/N-P 与 V6 位）以及认证配置一致。

Options 字段中与 IPv6 运行直接相关的位包括：

| 标志位 | 含义 |
|---|---|
| AT | 支持 OSPFv3 认证尾部（Authentication Trailer），置位时在报文末尾追加认证信息 |
| DC | 支持按需电路（Demand Circuit） |
| R | 始发设备为有效路由器 |
| NP | 支持 NSSA 区域 |
| MC | 支持组播转发计算 |
| E | 支持外部路由 |
| V6 | 参与 IPv6 路由计算；为 0 时该路由器或链路不参与 IPv6 计算 |

邻接状态迁移（Down → Init → 2-way → ExStart → Exchange → Loading → Full）、Master/Slave 协商以及 DR/BDR 非抢占选举机制均沿用 OSPFv2 的逻辑；DR 优先级由 1 字节 Rtr Pri 字段承载，且同样只在 Broadcast 与 NBMA 网络中选举。

#### 3.3 安全机制的变化

OSPFv3 自身报文中不再定义认证字段，认证职责交由网络层与报文尾部承担：一是利用 IPv6 的 IPSec 安全关联对 OSPFv3 报文做认证或加密；二是通过 Hello Options 中的 AT 位协商启用认证尾部，在报文末尾附加认证数据。工程部署时须保证区域内所有设备选用一致的认证方式，否则邻接会停滞在 Init 或 ExStart 阶段。

---
### 4. LSA 体系：拓扑与编址分离

#### 4.1 LSA 头部与泛洪范围编码

所有 OSPFv3 LSA 共用 20 字节头部：LS Age（2 字节）、LS Type（2 字节）、Link State ID（4 字节）、Advertising Router（4 字节）、LS Sequence Number（4 字节）、LS Checksum（2 字节）、Length（2 字节）。其中 Link State ID 只是本地 32 位标识符，与 IPv6 地址无关，与 LS Type 和 Advertising Router 共同唯一确定一条 LSA。

LS Type 的高 3 位携带通用属性，是 OSPFv3 相对 v2 的关键设计：

| 位 | 名称 | 作用 |
|---|---|---|
| U（最高位） | 未知 LSA 处理位 | U=0 时，不识别该功能的路由器把 LSA 视为链路本地范围，仅本地保存不泛洪；U=1 时按已知类型存储并泛洪 |
| S2 S1 | 泛洪范围 | `00` 链路本地范围；`01` 区域范围；`10` 自治系统范围；`11` 保留 |

泛洪范围由 LSA 自身显式声明，而不再依赖 LS Type 隐含约定，这使未来新增 LSA 类型时具备良好的向后兼容能力。

#### 4.2 八类 LSA 对照

| LS Type | 名称 | 产生者 | 泛洪范围 | 核心内容与相对 v2 的变化 |
|---|---|---|---|---|
| `0x2001` | Router-LSA | 每台路由器 | 区域 | 描述链路拓扑与开销，含 W/V/E/B 标志位；**不再携带任何 IPv6 地址** |
| `0x2002` | Network-LSA | DR | 区域 | 仅含 Attached Router（Router ID 列表）与 Options；**删除 Network Mask** |
| `0x2003` | Inter-Area-Prefix-LSA | ABR | 区域 | 对应 v2 的 Type3，通告区域间 IPv6 前缀与 Metric、PrefixOptions；前缀长度为 0 表示缺省路由 |
| `0x2004` | Inter-Area-Router-LSA | ABR | 区域 | 对应 v2 的 Type4，以 Destination Router ID 指明 ASBR；Options 描述的是**目的 ASBR** 的能力 |
| `0x2005` | AS-External-LSA | ASBR | 自治系统 | 通告外部 IPv6 前缀，含 E/F/T 位、可选 128 位 Forwarding Address 与 External Route Tag |
| `0x2007` | NSSA-LSA | NSSA 内 ASBR | NSSA 区域 | 对应 v2 的 Type7，由 ABR 在 7 转 5 时转换为 AS-External-LSA |
| `0x2008` | Link-LSA | 每台路由器的每个链路 | 链路本地 | **新增**：携带本接口链路本地地址、Rtr Pri、Options 以及该链路上的全部 IPv6 前缀 |
| `0x2009` | Intra-Area-Prefix-LSA | 路由器或 DR | 区域 | **新增**：引用某条 Router-LSA 或 Network-LSA，承载其关联的一个或多个 IPv6 前缀 |

Router-LSA 中的标志位在 v2 的 V/E/B 基础上增加了 W 位（Wild-Card Receiver，支持组播路由）；Link Type 取值 1 为点到点连接、2 为连接传送网络、4 为虚连接。PrefixOptions 中的 P（NSSA 前缀传播）、MC（纳入组播计算）、LA（本地接口地址）、NU（不纳入单播计算）用于控制前缀的语义与计算范围。

#### 4.3 两阶段 SPF 如何适配新 LSA

OSPFv3 的路由计算仍分两步：第一阶段仅使用 Router-LSA 与 Network-LSA 中的拓扑信息，以本设备为根构建最短路径树；第二阶段把前缀作为叶子挂到树上。但前缀来源变为 **Intra-Area-Prefix-LSA**：它要么通过 `Referenced LS Type = 0x2001` 与某台路由器的 Router-LSA 关联，描述点到点链路或末梢网段前缀；要么通过 `Referenced LS Type = 0x2002` 与某条 Network-LSA 关联，描述广播/NBMA 网段前缀。Link-LSA 则负责在链路本地范围内告知各邻居本接口的链路本地地址和前缀列表，并用于 DR 优先级协商。

这种「拓扑 LSA 不谈地址、前缀 LSA 不谈拓扑」的分工，使接口 IPv6 前缀变更只需重发 Intra-Area-Prefix-LSA 与 Link-LSA，避免波及最短路径树。

---
### 5. 与 OSPFv2 的横向对比与工程取舍

| 对比项 | OSPFv2 | OSPFv3 |
|---|---|---|
| 承载网络层 | IPv4（协议号 89） | IPv6（Next Header 89） |
| 兼容性 | 与 v3 不兼容 | 与 v2 不兼容，二者需分别运行 |
| 运行粒度 | 基于网段 | 基于链路，同链路前缀可不同 |
| 邻居标识 | 接口 IPv4 地址（虚连接用 Router ID） | 仅 Router ID |
| Router ID | 可自动从接口 IP 推导 | 必须手工配置 |
| 单链路多实例 | 不支持 | 支持，靠 Instance ID 区分 |
| 报文源地址/下一跳 | 接口 IPv4 地址 | 链路本地地址（虚连接除外） |
| 认证 | 报文头内 Auth Type + 认证字段 | IPSec 或 AT 认证尾部 |
| LSA 数量 | 1/2/3/4/5/7 等 | 新增 8 类 Link-LSA、9 类 Intra-Area-Prefix-LSA |
| 地址语义 | 含在 Router/Network LSA 中 | 独立由前缀 LSA 承载 |

在双栈网络中，OSPFv2 与 OSPFv3 通常并行部署、各自独立维护进程与 LSDB，互不干扰；这既保留了 IPv4 Present 业务的稳定性，又为 IPv6 演进提供了独立调节 Cost、区域与收敛参数的空间。

---
### 6. 分层排障与典型故障

| 故障现象 | 常见原因 | 排查与处置 |
|---|---|---|
| 邻居停留在 Down | 未配置 Router ID；接口未 接口使能 IPv6；链路本地地址缺失 | 检查 OSPFv3 接口信息，确认 Router ID 与 FE80 地址存在 |
| 邻居停留在 Init | 两端 Instance ID、Area ID、Hello/Dead 定时器或 Options（E/V6）不一致；IPv6 组播被过滤 | 抓包比对 Hello 报文，核对 OSPFv3 错误统计 |
| 邻居停滞 ExStart/Exchange | MTU 不匹配导致 DD 报文交互失败；认证尾部配置不一致 | 核对接口 IPv6 MTU 与 AT 认证参数 |
| 邻居 Full 但无 IPv6 路由 | 接口未产生 Intra-Area-Prefix-LSA；V6 位为 0；前缀被 PrefixOptions 的 NU 位排除 | 查 Intra-Area-Prefix-LSA 信息 与 OSPFv3 路由表 |
| 路由下一跳异常 | 误以为下一跳应是全球单播地址；虚连接未按规范使用 GUA 源地址 | 正常下一跳为对端链路本地地址，须与出接口一起查看 |
| 双栈业务割接震荡 | OSPFv2 与 OSPFv3 共用同一 Cost 规划却未分别验证路径 | 分别检查两张路由表并按协议独立调优 Cost |
