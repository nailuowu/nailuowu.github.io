---
title: VXLAN
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, VLAN]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/vxlan.md"
---

### 1. 产生背景与 Overlay 架构

#### 1.1 虚拟化数据中心对网络的三项挑战

服务器虚拟化使业务以虚拟机（VM）形式部署，VM 可在集群内任意主机间热迁移，且迁移时 IP 与网络状态必须保持不变，要求底层提供**跨三层物理网络的二层互通（大二层）**。同时多租户共享物理资源，要求租户间隔离而租户内同网段二层互通。传统网络在此暴露三个瓶颈：

| 瓶颈 | 表现 |
|---|---|
| MAC 表规格不足 | VM 数量激增，接入层二层交换机 MAC 表难以承载海量虚拟机 MAC |
| VLAN 数量不足 | 802.1Q 的 VID 仅 12 bit（最多 4094 个可用），远不能满足大型云的租户规模 |
| 迁移范围受限 | 传统二层VLAN 无法跨越三层边界，VM 热迁移只能局限在小范围二层域内 |

#### 1.2 VXLAN 的定位

VXLAN（Virtual eXtensible Local Area Network，RFC 7348）是一种 **MAC-in-UDP 的 Overlay 隧道技术**：把原始二层以太帧封装在 UDP 报文中，借助物理网络的三层路由传输，在三层 Underlay 之上构建逻辑上的虚拟大二层 Overlay。

| 挑战 | VXLAN 应对 |
|---|---|
| MAC 表规格 | 除 VXLAN 边缘设备外，Underlay 中间设备只按外层 IP/MAC 转发，不学习 VM 的 MAC |
| 隔离能力 | 引入 24 bit 的 **VNI**，支持约 1600 万个逻辑网段 |
| 迁移范围 | 同一 VNI 的 VM 即使物理位置跨三层网络，逻辑上仍位于同一二层域 |

**Underlay 与 Overlay**：Underlay 是由物理交换机组成的承载网，通常运行 OSPF 或 EBGP 提供 VTEP 之间的三层可达性，不感知 Overlay 内主机与路由；Overlay 是借助隧道在 Underlay 上搭建的逻辑二/三层网络，拥有独立的转发平面与控制协议。按 VTEP 所在位置，Overlay 分为 **Network Overlay**（隧道端点均为物理交换机，分集中式与分布式网关）、**Host Overlay**（隧道端点为服务器内 vSwitch，Spine/Leaf 仅做高速 IP 转发）与 **Hybrid Overlay**（虚拟与物理交换机混合作为端点）。

---
### 2. VXLAN 报文格式

VXLAN 封装自外向内为：外层以太帧头 → 外层 IP 头 → UDP 头 → VXLAN 头 → 原始二层以太帧（含内层 IP 与载荷）。

| 字段 | 位置 | 含义 |
|---|---|---|
| 外层源/目的 IP | 外层 IP 头 | 源为源端 VTEP IP，目的为对端 VTEP IP |
| 源 UDP 端口 | UDP 头 | 由内层报文特征哈希计算，用于在 Underlay 中实现 ECMP 负载分担 |
| 目的 UDP 端口 | UDP 头 | 固定 **4789**（IANA 为 VXLAN 分配） |
| Flags | VXLAN 头 | 8 bit，标准取值 `00001000`（I 位为 1 表示 VNI 有效） |
| VNI | VXLAN 头 | 24 bit VXLAN 网络标识，区分 Overlay 二层/三层域 |
| 保留字段 | VXLAN 头 | 8 bit + 24 bit，华为 CloudEngine S 系列对保留字段有自定义 |

---
### 3. 核心概念与业务接入

| 概念 | 说明 |
|---|---|
| NVE（Network Virtualization Edge） | 运行 VXLAN 的网络虚拟化边缘实体，可为硬件交换机或虚拟交换机；负责在三层网络上构建二层虚拟网络 |
| VTEP（VXLAN Tunnel Endpoint） | 位于 NVE 中的隧道端点，执行 VXLAN 封装与解封装；一对 VTEP 地址确定一条 VXLAN 隧道，通常使用 Loopback 接口地址 |
| VNI | **L2 VNI** 类似 VLAN ID，标识二层广播域；**L3 VNI** 关联 VPN 实例，用于跨子网的三层转发 |
| BD（Bridge Domain） | 广播域，类似传统 VLAN；一个 BD 绑定一个 L2 VNI，VXLAN 网络内广播仅在 BD 内泛洪 |
| VBDIF | 基于 BD 创建的三层逻辑接口，类似 VLANIF，作为 VXLAN 内终端的网关，实现不同 BD 间及 VXLAN 与非 VXLAN 网络间通信 |

**业务接入点（VAP）** 把传统二层流量注入 BD，主要有两种方式：

- **二层子接口方式**：在物理口上创建二层子接口，按流封装类型（`dot1q`、`untag`、`default`、`qinq`）匹配不同 VLAN/标签的帧并绑定到指定 BD；
- **VLAN 绑定方式**：在 BD 视图下执行 二层子接口绑定 VLAN，把全局 VLAN 的流量整体注入 BD。

---
### 4. 隧道建立与 MAC 地址学习

#### 4.1 静态 VXLAN 隧道

只要两端 VTEP 三层路由可达，手工配置本端 `source`、远端 头端复制对等体列表 与 VNI 即可建立隧道。N 台设备全互联需手工配置 `N(N-1)/2` 条头端复制列表，配置工作量大且无控制平面，故适合小规模或实验验证。

#### 4.2 数据平面「泛洪与学习」

静态 VXLAN 通过数据平面流量泛洪完成 VTEP 发现与主机信息（MAC、IP、VNI、网关 VTEP）学习：

1. PC1 发送 ARP 请求广播帧，SW1 根据子接口/VLAN 绑定判断所属 BD 与 VNI，同时把 PC1 源 MAC 记录到该 BD 的 MAC 表（出接口为本地接入端口）；
2. SW1 对 ARP 请求做 VXLAN 封装，按头端复制列表向所有远端 VTEP 复制发送（BUM 转发）；
3. SW2 解封装后，把 PC1 的 MAC 记录到 BD 的 MAC 表，出接口指向 SW1 的 VTEP 地址，并在本地 BD 内广播 ARP；
4. PC2 单播回复 ARP 应答，SW2 学习 PC2 的本地 MAC，并封装 VXLAN 发往 VTEP 1.1.1.1；SW1 解封装后记录 PC2 的 MAC 与远端 VTEP 对应关系，转发给 PC1。

此后同子网已知单播即按 BD 内 MAC 表直接封装为单播 VXLAN 报文，不再泛洪。**BUM（Broadcast / Unknown unicast / Multicast）流量**则始终按头端复制列表在 VTEP 间复制多份。泛洪学习带来大量广播开销，这是引入 BGP EVPN 作为控制平面的核心动因。

---
### 5. 同子网与跨子网转发流程

#### 5.1 同子网二层转发

PC1 与 PC2 属同一 VNI 且 MAC 表项已知：PC1 发出单播帧 → 源 VTEP 查 BD 的 MAC 表得到出接口为远端 VTEP → 封装 VXLAN 头（VNI=L2 VNI）与外层 IP 头（目的为对端 VTEP）→ 经 Underlay 路由转发 → 对端 VTEP 解封装，查本地 BD 的 MAC 表从对应端口发给 PC2。

#### 5.2 跨子网三层转发（集中式网关示例）

PC1（192.168.1.10/24，BD 100 / VNI 10000）访问 PC2（192.168.2.10/24，BD 200 / VNI 20000），网关集中在 SW3：

1. PC1 判断目的跨网段，把报文发往网关 MAC（VBDIF100）；
2. SW1 执行 L2 查表，发现目的 MAC 对应远端 VTEP（SW3），封装 VNI 10000 发往 SW3；
3. SW3 解封装发现目的 MAC 为自身 VBDIF100 的 MAC，转交路由模块做 L3 查表，匹配 VBDIF200 的直连路由；
4. 查 ARP 得到 PC2 的 MAC，再查 MAC 表得知出接口为远端 VTEP（SW2），封装 VNI 20000 发往 SW2；
5. SW2 解封装，目的 MAC 非自身接口 MAC，执行 L2 查表转发给 PC2。

---
### 6. 集中式网关与分布式网关

| 维度 | 集中式网关 | 分布式网关 |
|---|---|---|
| L3 网关位置 | 集中部署在一台（或一对）设备上 | 每个 VTEP 节点同时承担 L2 与 L3 网关 |
| 跨子网流量路径 | 所有跨子网流量均绕行集中网关，可能次优 | 本地网关直接转发，路径最优 |
| ARP 表项压力 | 集中网关需维护全网终端 ARP，易成规格瓶颈 | 每个 VTEP 只学习本地下挂终端 ARP，扩展性强 |
| 配置复杂度 | 简单，便于集中管理 | 相对复杂，通常需配合 BGP EVPN 同步主机路由 |

数据中心推荐 **Spine-Leaf + 分布式网关**架构：Spine 执行高速三层路由转发且不感知 VXLAN，Leaf 负责资源接入与 VXLAN 封装/解封装；Leaf 与 Spine 全连接形成 ECMP 路径。当 Leaf 组成 M-LAG 双活接入网关时，两台设备的 NVE 接口 IP 与 MAC 必须相同，且需配置 Monitor-link（Server Leaf）或逃生路由（Border Leaf）应对故障场景。

---
### 7. VXLAN QoS 与广播优化

VXLAN 封装会改变报文的优先级字段位置，需要在原始报文 QoS 优先级、设备内部本地优先级与封装后外层优先级之间做映射：

- 缺省情况下，加封装报文的**外层 802.1p** 由内部优先级映射，内层 802.1p 保持不变；配置 `qos phb marking 8021p disable` 后外层 802.1p 置 0；
- 缺省情况下，加封装报文的**外层 DSCP 为 0**，内层 DSCP 保持不变；配置 使能 DSCP 标记 后外层 DSCP 由内部优先级映射；
- 对端 VTEP 解封装前依据外层 DSCP/802.1p 映射回内部优先级，保证 Underlay 中按业务等级调度。

在 BD 内为减少 BUM 泛洪，可在接入侧配置端口隔离使用户间无法二层互通，再在 VBDIF 上开启本地 ARP 代理实现同网段隔离用户互通。更彻底的方案是由 BGP EVPN 控制面同步主机信息做 ARP 广播抑制与 MAC 通告。

---
### 8. 分层排障

| 现象          | 排查方向                                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------------- |
| VXLAN 隧道未建立 | 两端 VTEP IP 之间 Underlay 三层不可达（IGP/BGP 未发布 Loopback）；静态 头端复制对等体列表 遗漏或错误；动态隧道需检查 BGP EVPN 对等体与 Type 3 路由 |
| 同子网不通       | BD 与 VNI 映射两端不一致；业务接入点封装类型（untag/dot1q/qinq）与终端实际 VLAN 不匹配；BD 内 MAC 表未学到或指向错误 VTEP                               |
| 跨子网不通       | 网关 VBDIF 未配置或 IP 错误；集中式网关到两端 VTEP 隧道不完整；L3 网关上 ARP 或路由缺失；分布式网关需检查 L3 VNI 与 VPN 实例 RT                             |
| BUM 泛洪过大    | 静态泛洪学习场景下 ARP 广播多，建议引入 BGP EVPN、开启 ARP 广播抑制与本地 ARP 代理                                                            |
| ECMP 不分担    | Underlay 链路哈希未包含 UDP 源端口，或 VXLAN 源 UDP 端口未基于内层流特征哈希                                                              |
| MTU 丢包      | VXLAN 封装增加约 50 字节，Underlay 接口 MTU 需相应调大或调整 TCP MSS                                                               |
