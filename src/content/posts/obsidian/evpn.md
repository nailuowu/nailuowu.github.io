---
title: EVPN
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, BGP, VLAN, MPLS, VPLS]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/evpn.md"
---

### 1. 产生背景：从 VPLS 到 EVPN

#### 1.1 VPLS 的固有缺陷

VPLS（Virtual Private LAN Service）在 MPLS 网络上模拟二层交换：创建承载隧道与 PW（伪线）、创建 VSI、把 PW 与 AC 绑定到 VSI，通过**数据平面广播泛洪**学习 MAC 地址。它在 CE 双归接入时暴露三个问题：

1. **单活接入与负载不均**：为避免环路，CE 双归中一条链路被阻塞，PE 间也无法形成多路径，链路利用率低；
2. **故障收敛慢**：链路故障后需发送 MAC-Withdraw 通知远端清除大量 MAC 并重新学习，收敛时间与 MAC 数量强相关（可达十秒级）；
3. **部署复杂**：缺少控制平面统一分发 MAC 与隧道端点信息。

#### 1.2 EVPN 的定位

EVPN（Ethernet Virtual Private Network，RFC 7432）引入 **MP-BGP 控制平面**统一传递 MAC 与 IP 地址，实现**转控分离**：控制面由 BGP EVPN 路由负责主机信息通告、隧道端点发现与多归属协同；数据面可承载于 MPLS、VXLAN、GRE、SRv6 等多种隧道。由此带来 CE 多活接入、全路径负载分担、快速收敛、PE 成员自动发现、环路避免与广播优化等价值，并随 Type 5 等路由扩展同时支持 L2VPN 与 L3VPN，广泛应用于数据中心（RFC 8365 NVO）、园区网、广域网与 SD-WAN。

---
### 2. 基本术语与三张转发表

| 术语 | 含义 |
|---|---|
| ES / ESI | Ethernet Segment，用户站点连接到 PE 的一组以太链路；ESI 为 10 字节全局唯一标识，同一 ES 双归的两个 PE 必须配置相同 ESI（手工 Type 0，或由 LACP System MAC + Port Key 生成 Type 1 等） |
| EVI | EVPN 实例，标识一个 EVPN 客户 |
| MAC-VRF | PE 上属于某个 EVI 的 MAC 地址表，不同 EVI 拥有独立 MAC 表 |
| RD / RT | RD 唯一标识 EVI 以区分不同实例路由；RT 扩展团体属性控制 EVPN 路由的引入与发布 |
| DF（Designated Forwarder） | CE 多归属场景下，被选举为唯一向 CE 转发 BUM 流量的 PE |
| ESI Label | Type 1 路由携带的扩展团体属性，用于多归水平分割与快速收敛 |
| BUM | 广播、未知单播、组播流量 |

EVPN 维护三张表指导转发：**MAC-VRF 表**（已知单播）、**BUM 流量转发表**（广播/未知单播/组播）、**ES 成员信息表**（记录各 ESI 对应的 PE 成员及 ESI 标签）。

---
### 3. BGP EVPN 协议框架与五类路由

EVPN 在 MP-BGP 中定义新 NLRI（EVPN NLRI），由 `MP_REACH_NLRI` 属性携带，**AFI = 25（L2VPN）、SAFI = 70（EVPN）**；下一跳为 VTEP/PE 地址，RD/RT 及 MAC Mobility、ESI Label、ES-Import RT、EVPN Router's MAC 等扩展团体属性承载控制信息。

| 路由类型 | 名称 | 核心作用 | 携带标签 |
|---|---|---|---|
| Type 1 | Ethernet A-D Route | 分 per ES 与 per EVI 两种：快速收敛（批量撤销 MAC）、别名（多归路径分担）、多活指示、通告 ESI 标签实现水平分割 | ESI Label |
| Type 2 | MAC/IP Advertisement Route | 主机 MAC 通告、MAC/IP 绑定、ARP 通告、主机 IP 路由通告与 MAC 迁移；含 MAC/IP、二层 VNI、三层 VNI 等 | 单播标签 / L2 VNI、L3 VNI |
| Type 3 | Inclusive Multicast Route | 组播隧道端点自动发现、VXLAN 隧道动态建立与 BUM 转发表生成；PMSI 属性中 Tunnel Type=6（Ingress Replication） | BUM 标签 / L2 VNI |
| Type 4 | Ethernet Segment Route | ES 成员自动发现、DF 选举；携带 ESI 与 ES-Import RT | 无标签 |
| Type 5 | IP Prefix Route | 传播主机或网段 IP 前缀，支持 L3VPN 与访问外部网络 | L3 VNI |

#### 3.1 两阶段工作流程

- **启动阶段**：建立 EVPN 实例与空 MAC-VRF → 交互 **Type 3** 建立 BUM 流量转发表 → 多归场景交互 **Type 4** 完成 ES 发现与 DF 选举 → 交互 **Type 1** 分发 ESI 标签，形成 ES 成员信息表；
- **流量转发阶段**：CE 侧流量触发 PE 本地学习 MAC，并通过 **Type 2** 向远端通告 MAC/IP，后续按标签执行单播转发。

---
### 4. 多归属关键机制

| 机制 | 实现 | 价值 |
|---|---|---|
| DF 选举 | Type 4 路由携带 ESI 与 ES-Import RT；PE 启动定时器（缺省 3 秒）收集同 ES 的 PE 列表并按序选出 DF；缺省基于接口选举，可改为基于 VLAN 选举以均衡 BUM 流量 | 同一 ES 只由一台 PE 向 CE 转发 BUM，避免发送多份 |
| 水平分割 | Type 1（per ES）携带 ESI Label；PE 向同 ES 的另一 PE 发 BUM 时打上该 ESI 标签，接收方识别是自己分配的标签即丢弃 | 防止 BUM 流量从 CE 绕回同一 ES 形成环路 |
| 别名（Aliasing） | 结合 Type 1（per EVI）与 Type 1（per ES），即使某多归 PE 未学习到某 MAC，远端仍可把流量分担到该 PE | 实现多归全路径负载分担 |
| 批量撤销与快速收敛 | PE 检测到 CE 链路故障，撤销本地 MAC 并发送 Ethernet A-D per ES 路由，通知所有远端一次性撤销该 ES 的全部 MAC | 收敛时间不再与 MAC 数量线性相关 |
| 负载分担 | 远端 PE 的 MAC-VRF 中为同一 MAC 形成指向多个归属 PE 的下一跳与标签，按负载分担算法选路 | 全路径 ECMP |

---
### 5. EVPN 与 VXLAN 结合（VXLAN EVPN / NVO）

静态 VXLAN 无控制面，N 节点需 N(N−1)/2 条头端列表且泛洪学习 MAC。BGP EVPN 作为 VXLAN 控制面后，把 VTEP 发现与主机信息学习**从数据平面转移到控制平面**：

1. **隧道自动建立**：VTEP 间互发 **Type 3** 路由传递二层 VNI 与 Originating Router's IP（VTEP IP），若 VTEP 三层可达即建立动态 VXLAN 隧道，并对相同 VNI 生成头端复制列表用于 BUM 转发；
2. **主机 MAC / ARP / IP 通告**：**Type 2** 路由在不同场景携带不同内容——MAC 路由仅含 MAC + 二层 VNI；ARP 类型路由含 MAC + IP + 二层 VNI，用于 ARP 广播抑制与虚拟机迁移；IRB 类型路由含 MAC + IP + 二层 VNI + 三层 VNI，用于分布式网关主机 IP 路由通告；
3. **外部路由通告**：**Type 5** 路由携带 IP 前缀与三层 VNI，把 VXLAN 外部网络路由注入 Fabric，指导内部主机访问外网。

在 VXLAN 场景中，Type 2/Type 5 路由通过 `EVPN Router's MAC Extended Community` 携带 VTEP 的 Router MAC，用于对称 IRB 转发时确认目的 VTEP 需执行三层查表。

#### 5.1 对称 IRB 与非对称 IRB

| 模式 | 转发行为 | 特点 |
|---|---|---|
| 非对称 IRB | Ingress VTEP 执行 L3 + L2 两次查表，Egress VTEP 仅执行 L2 查表；VTEP 间不传递 32 位主机 IP 路由，报文使用 L2 VNI | 控制面简单，但两端操作不对称 |
| 对称 IRB（华为实现） | Ingress 与 Egress VTEP 均执行 L3 查表；新增 IP VPN 实例与 L3 VNI，VBDIF 绑定 VPN 实例，VTEP 间通过 IRB 路由传递 32 位主机路由与 Router MAC | 两端操作对称、便于租户隔离与策略控制，是分布式网关主流实现 |

RT 匹配上，EVPN 实例的 RT 控制 MAC/IP 路由进入 BD 的 EVPN 路由表，IP VPN 实例的 `vpn-target evpn` 控制主机 IP 路由进入对应 IP VPN 实例路由表；只有路由 RT 与本地 EVPN IRT 及 IP VPN IRT（EVPN）均不匹配时才丢弃。

#### 5.2 关键增强特性

- **ARP 广播抑制**：三层网关使能主机信息收集后依据 ARP 生成 IRB/ARP 类型路由并同步到二层网关；二层网关收到 ARP 请求时若查到目的 IP 对应主机信息，直接把广播目的 MAC 替换为单播 MAC，实现「广播变单播」；
- **本地 ARP 代理 + Anycast Gateway**：在 VBDIF 开启本地 ARP 代理，由网关响应同网段 ARP 并以三层主机路由转发，ARP 报文被抑制在本地 VTEP 下；不同 VTEP 上相同编号 VBDIF 配置相同 IP 与 MAC，VM 迁移后无需重新解析网关 ARP，且不触发 ARP 冲突告警；
- **MAC Mobility**：Type 2 路由携带 MAC Mobility 扩展团体属性与递增序列号 Sequence Number，宣告 VM 从一台 VTEP 迁移到另一台 VTEP，其他 VTEP 收到更高序列号的路由后撤销旧路由并刷新表项（Sequence 由新网关递增后通告）；Sticky 位为 1 表示 MAC 固定不可迁移。

---
### 6. 接入服务模式与跨域 EVPN

PE 上 EVPN 实例接入用户网络有三种常见服务模式：**Port Based**（物理接口直接绑定 EVI，仅二层）、**VLAN Based**（子接口分别绑定不同 EVI，支持二/三层）、**VLAN Bundle / VLAN-Aware Bundle**（不同 VLAN 映射至同一或不同 EVI，支持二/三层）。

跨域 EVPN 借鉴跨域 MPLS VPN，提供三种方案：

| 方案 | 邻居关系 | 标签层次 |
|---|---|---|
| Option A | PE 与 ASBR 建 EVPN 邻居，ASBR 间不跑 EVPN，通过子接口绑定 VPN 传 IP 路由 | 域内两层标签，域间无标签 |
| Option B | PE-ASBR 与 ASBR-ASBR 均建 EVPN 邻居，ASBR 收到 MAC/IP 路由后改下一跳为自己并重分配标签 | 域内两层，域间一层 EVPN 标签 |
| Option C | 两端 PE 间建立端到端 BGP LSP 与 EVPN 邻居，ASBR 不感知 MAC/IP 路由 | 域内三层，域间两层（EVPN + BGP 标签） |

---
### 7. 典型应用场景

| 场景 | 数据面 / 控制面 | 价值 |
|---|---|---|
| 云数据中心（RFC 8365 NVO） | VXLAN + BGP EVPN，Spine 作 RR，Leaf 部署分布式网关 + M-LAG | 多租户大二层、VM 自由迁移、双活接入 |
| 虚拟化园区网 | VXLAN + BGP EVPN，Border/Edge 分层 | 终端策略统一、用户移动不改 IP |
| 广域 L2VPN / L3VPN | MPLS + EVPN，替代 VPLS | 多活、ECMP、快速收敛，支持 E-LINE/E-TREE/E-LAN |
| SD-WAN | IPsec VPN + EVPN（RR 与 CPE 间传递 Overlay VPN 路由） | 站点信息自动分发与智能选路 |

---

### 8. 分层排障

| 现象 | 排查方向 |
|---|---|
| EVPN 对等体未建立 | EVPN Overlay 功能 未配置；Loopback 之间路由不可达；BGP L2VPN-EVPN 地址族未激活邻居 |
| 动态 VXLAN 隧道未建立 | Type 3 路由未收发或 VNI 不一致；VTEP IP 不可达；RT 匹配错误 |
| 主机 MAC 未同步 | Type 2 路由未生成或 RT 不匹配；EVPN 实例未绑定 BD；本地未学习到主机 MAC |
| 分布式网关跨子网不通 | L3 VNI 与 IP VPN 实例未绑定；IRB 路由未使能 IRB 路由发布；未开启 ARP 主机路由收集 导致无 32 位主机路由 |
| BUM 流量重复或成环 | 多归 ESI 配置不一致；DF 选举异常或 ES-Import RT 错误；ESI 标签水平分割未生效 |
| VM 迁移后流量不更新 | MAC Mobility 序列号未递增；Sticky 位误设为 1 禁止迁移 |
