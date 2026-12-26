---
title: VLAN
pubDate: 2026-12-26
category: 华为 Datacom
tags: [理论笔记, 华为, VLAN, MSTP, Eth-Trunk, VRRP]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/vlan.md"
---

### 1. 产生背景与协议定位

#### 1.1 共享交换网络的广播域问题

二层交换机依据 MAC 地址表转发已知单播，但对**广播帧、组播帧与未知单播帧**执行泛洪。当网络中只有一台或少量交换机时，整张交换网络构成一个二层**广播域（Broadcast Domain）**：任一主机发出的广播会到达域内所有主机；即便只是已知单播，只要路径上有交换机缺少该目的 MAC 的表项，仍会泛洪出大量非目的主机不该收到的「垃圾流量」。广播域越大，带宽浪费越严重，窃听与欺骗等安全风险也越高，且故障或广播风暴的影响范围难以收敛。

#### 1.2 VLAN 的核心价值

VLAN（Virtual Local Area Network，虚拟局域网）把一个物理 LAN 在逻辑上划分为多个独立的广播域：

| 收益 | 说明 |
|---|---|
| 限制广播域 | 广播、组播与未知单播泛洪被限制在所属 VLAN 内部，节省带宽并提升交换处理能力 |
| 增强安全 | 不同 VLAN 成员二层隔离，不能直接互访，必须经三层设备并按策略转发 |
| 灵活构建虚拟工作组 | 成员划分不受物理位置限制，可按部门、业务、应用组织逻辑网络 |
| 提升健壮性 | 一个 VLAN 内的环路、风暴或故障不会波及其他 VLAN |

一个 VLAN 通常对应一个逻辑子网：同 VLAN 同网段的主机之间直接二层通信，不同 VLAN 之间必须借助路由器、三层交换机或防火墙完成三层通信。

---
### 2. IEEE 802.1Q 帧格式与标签语义

交换机要跨设备区分不同 VLAN 的帧，必须在帧中加入显式标识。**IEEE 802.1Q（Dot1q）** 规定在以太网帧的「目的 MAC + 源 MAC」之后、「Length/Type」之前插入 **4 字节 VLAN Tag**：

| 字段 | 长度 | 含义 |
|---|---|---|
| TPID | 16 bit | 标签协议标识符，取值 `0x8100` 表示 802.1Q 帧；不支持 802.1Q 的设备收到会丢弃。与邻居设备互通时，若对端使用非 `0x8100` 的自定义 TPID，本端须同步修改 |
| PRI | 3 bit | 优先级（802.1P），0～7，值越大优先级越高，用于 QoS 拥塞时优先调度 |
| CFI | 1 bit | 标准格式指示位，兼容以太网与令牌环网；以太网中固定为 0 |
| VID | 12 bit | VLAN ID，取值 0～4095，其中 0 与 4095 为协议保留，**可用范围 1～4094** |

带 Tag 的帧称为 **Tagged 帧**，未带 Tag 的原始帧称为 **Untagged 帧**。普通终端网卡通常只收发 Untagged 帧，无法识别 Tagged 帧；而华为交换机为提高内部处理效率，**交换机内部流转的帧一律携带 Tag**，只在出接口按规则决定是否剥离。

---
### 3. PVID 与 VLAN 划分方式

#### 3.1 缺省 VLAN（PVID）

每个二层接口无论类型如何都有一个缺省 VLAN ID，即 **PVID（Port VLAN ID）**，华为设备缺省为 **1**。当接口收到 Untagged 帧时，交换机会为其打上该接口 PVID 的 Tag，再在交换机内部按该 VLAN 转发；因此 PVID 是「Untagged 帧进入交换机时的归属判定依据」。

#### 3.2 五种 VLAN 划分方式

| 划分方式 | 依据 | 优点 | 局限 |
|---|---|---|---|
| 基于接口（最常用） | 物理接口 PVID | 简单直观、实现容易、安全性好 | 终端换端口后 VLAN 归属可能改变，需重新配置 |
| 基于 MAC 地址 | 帧源 MAC 与 VLAN 映射表 | 终端移动后 VLAN 归属不变，适合固定授权接入 | 配置量大，恶意用户伪造 MAC 可绕过，安全性不高；推荐在 Hybrid 接口上配置 |
| 基于 IP 子网 | 源 IP 与子网掩码 | 按网段自动归属，减少配置 | 需解析三层字段，且终端 IP 变化时归属随之变化 |
| 基于协议 | 以太网帧协议类型与封装格式 | 可按协议族区分业务 | 应用场景较窄 |
| 基于策略 | 接口 + MAC + IP 等组合策略 | 灵活度最高，可按组合条件精确划分 | 配置与维护复杂度最高 |

在 Access 与 Trunk 接口上，只有基于 MAC 划分的 VLAN 与 PVID 相同时才能使用 MAC VLAN 功能，因此**基于 MAC 地址划分 VLAN 推荐在 Hybrid 接口上部署**。

---
### 4. 三类二层接口及收发规则

#### 4.1 Access 接口

用于连接只收发 Untagged 帧的终端（PC、服务器等），**只能加入一个 VLAN**。

- **接收 Untagged 帧**：无条件接收并打上接口 PVID 的 Tag；
- **接收 Tagged 帧**：仅当 VID 等于 PVID 时接收，否则丢弃；
- **发送帧**：仅当 VID 等于 PVID 时剥离 Tag 发出，否则禁止发出。

因此 Access 接口**发出的数据帧一定不带 Tag**。

#### 4.2 Trunk 接口

用于交换机互联或连接路由器/防火墙子接口、AP 等，允许多个 VLAN 的 Tagged 帧通过，需配置 PVID（缺省 1）与**允许通过 VLAN 列表**（缺省含 VLAN 1）。

- **接收 Untagged 帧**：打上 PVID 后再判断 PVID 是否在允许列表中，在则接收，否则丢弃；
- **接收 Tagged 帧**：VID 在允许列表中则接收，否则丢弃；
- **发送帧**：VID 不在允许列表中则丢弃；在列表中时，**VID 等于 PVID 则剥离 Tag 发出，不等于 PVID 则保留 Tag 发出**。

因此 Trunk 接口发出的数据帧**只有一个 VLAN（即 PVID）不带 Tag，其余均带 Tag**。工程中通常把 Trunk 的 PVID 设为一个不承载业务的「闲置 VLAN」，使所有业务 VLAN 都带标签传输，避免两端 PVID 不一致造成 VLAN 串扰。

#### 4.3 Hybrid 接口

华为设备缺省接口类型，既连接终端也连接交换机/路由器。除 PVID 外维护**两张允许列表**：`Untagged VLAN ID 列表`（缺省含 VLAN 1）与 `Tagged VLAN ID 列表`，两张列表中的 VLAN 都允许通过。

- **接收帧**：规则与 Trunk 相同——Untagged 帧打 PVID 后检查是否在两张列表之一，Tagged 帧检查 VID 是否在两张列表之一；
- **发送帧**：VID 在 Tagged 列表中则带 Tag 发出；在 Untagged 列表中则剥离 Tag 发出。

与 Trunk 最关键的区别是：**Hybrid 可按需让多个 VLAN 的帧不带 Tag 发出**，适合一台接口同时面向普通终端与「不上 Tag 但需互通」的服务器等灵活场景。

#### 4.4 三类接口收发对照

| 场景 | Access | Trunk | Hybrid |
|---|---|---|---|
| 收 Untagged | 打 PVID 后无条件接收 | 打 PVID，校验允许列表 | 打 PVID，校验 Tagged/Untagged 列表 |
| 收 Tagged | 仅 VID=PVID 接收 | 校验允许列表 | 校验 Tagged/Untagged 列表 |
| 发帧 | 仅 VID=PVID 时剥 Tag 发出 | VID=PVID 剥 Tag，否则带 Tag | 按 Untagged / Tagged 列表决定剥或不剥 |
| 可加入 VLAN 数 | 1 | 多个 | 多个 |

---
### 5. 跨交换机转发全流程推演

典型组网：SW1、SW2 通过 Trunk 互联（PVID=1，允许 VLAN 10/20），两端 Access 口分别接 VLAN 10 与 VLAN 20 主机。VLAN 10 的 PC1 向 SW2 侧同 VLAN 的 PC4 发送数据：

1. PC1 发出 Untagged 帧，进入 SW1 Access 口（PVID=10），SW1 打上 VID=10 的 Tag；
2. SW1 查 MAC 表得知目的 MAC 应从上联 Trunk 口转发，VID=10 在允许列表中且不等于 PVID=1，故**保留 Tag 发出**；
3. SW2 的 Trunk 口收到 Tagged 帧，VID=10 在允许列表中，接收并在 VLAN 10 内查 MAC 表；
4. 从 SW2 连接 PC4 的 Access 口（PVID=10）发出，VID 等于 PVID，**剥离 Tag 后以 Untagged 帧送达 PC4**。

若 PC1 发往 VLAN 20 的主机，则在 SW1 内部即因 VLAN 隔离无法在二层到达，必须交由三层网关转发。

---
### 6. Hybrid 灵活组网推演

需求：VLAN 10 与 VLAN 20 的不同部门用户**不能互访**，但都要访问 VLAN 100 的共享服务器，且服务器与用户终端网卡均只收发 Untagged 帧。

- SW1 接用户的 Hybrid 口：PVID 分别为 10/20，`untagged vlan 10 100`（用户端口收到服务器发来的 Untagged 帧时打 PVID，而发出时 VLAN 100 帧被剥 Tag 直接送达用户）；
- SW1 上联 SW2 的 Hybrid 口：`tagged vlan 10 20 100`，跨交换机保持标签以区分部门；
- SW2 接服务器的 Hybrid 口：PVID=100，`untagged vlan 10 20 100`，服务器回包作为 Untagged 帧进入时被标为 VLAN 100，发往用户时 VLAN 10/20 帧被剥 Tag。

由此，用户之间虽同处二层却因 VLAN 不同无法直接通信，而经 VLAN 100 网关或代理即可访问共享服务器，无需为每个部门单独布线或增加三层接口。

---
### 7. VLAN 间通信的三种实现

| 方案 | 机制 | 优缺点 |
|---|---|---|
| 路由器物理接口 | 每个 VLAN 占用一个路由器物理三层接口，交换机上联口设 Access；路由器接口作该 VLAN 网关 | 路由器三层接口不处理 Tag，配置直观；但一个 VLAN 消耗一个物理口，**扩展性极差** |
| 路由器子接口（单臂路由） | 一个物理口上创建多个逻辑子接口，对接交换机 Trunk；子接口通过 `dot1q termination vid` 终结指定 VLAN 的 Tag，接收时剥 Tag 做三层转发、发送时加回 Tag | 节省物理接口；需配置 使能 ARP 广播 使子接口能处理 ARP 广播；单物理链路可能成为带宽瓶颈 |
| 三层交换机 VLANIF | 为每个 VLAN 创建编号相同的三层逻辑接口 VLANIF（如 VLAN 10 对应 VLANIF 10），配置网关 IP；VLANIF 支持 Tag 剥离与添加 | 交换与路由由同一设备内部完成，转发效率高、扩展性好，是园区网主流方案 |

**VLANIF 三层转发五步推演**（PC1 位于 VLAN 10，PC2 位于 VLAN 20，网关分别为 VLANIF10/20）：

1. PC1 用掩码判断目的 IP 不在本网段，把报文发往默认网关，帧目的 MAC 为 VLANIF10 的 MAC；
2. 二层交换模块依据目的 MAC 判断应交由路由模块处理；
3. 路由模块解析目的 IP，查路由表匹配到 VLANIF20 的直连路由；
4. 因是最后一跳，查 ARP 表获得 PC2 的 MAC，交由交换模块重新封装帧；
5. 交换模块查 MAC 表确定出接口及 Tag 规则，经 Access 口剥离 Tag 发出，源 MAC 为 VLANIF 接口 MAC、目的 MAC 为 PC2 MAC。

---
### 8. VLAN 规划与无线 VLAN Pool

#### 8.1 规划原则

- VLAN ID 建议**连续分配**并与 IP 子网关联（如 VLAN 10 ↔ `192.168.10.0/24`），便于记忆、 ACL 与路由聚合；
- 区分**业务 VLAN、管理 VLAN、互联 VLAN**：二层交换机通常使用 VLANIF 地址作管理地址，同一二层网络中的交换机建议共用同一管理 VLAN 与同网段管理 IP；还需预留设备互联 VLAN、WLAN 管理 VLAN（AP-AC CAPWAP）、访客 VLAN 等；
- 最常用的划分方式仍是**基于接口**；单 VLAN 对应一个二层广播域，不宜过大也不宜过碎。

#### 8.2 VLAN Pool（WLAN 场景）

无线终端移动性强，一个 SSID 通常对应一个业务 VLAN 与子网；在场馆入口、酒店大堂等密集区域，为保证 IP 地址充足而扩大 VLAN 子网会使广播域膨胀，ARP/DHCP 广播引发拥塞。VLAN Pool 允许一个 SSID 对应多个 VLAN，并提供两种分配算法：

| 算法 | 机制 | 优点 | 缺点 |
|---|---|---|---|
| 顺序分配 `even` | 按 STA 上线顺序依次分配，尽量使各 VLAN 用户数均衡 | 负载均匀 | 同一 STA 重新上线时 VLAN 与 IP 可能变化 |
| HASH 分配 `hash` | 依据 STA MAC 地址哈希选择 VLAN | 用户多次上线通常获得固定 VLAN 与 IP | 各 VLAN 用户数可能不均衡 |

---
### 9. 与其他技术的协同

| 协同技术 | 关系 |
|---|---|
| STP / RSTP / MSTP | STP 阻塞冗余链路消除二层环路；MSTP 将多个 VLAN 映射到不同实例，使不同 VLAN 拥有不同生成树，实现 VLAN 级负载分担（缺省所有 VLAN 映射到 Instance 0） |
| Eth-Trunk / 堆叠 / M-LAG | Trunk 链路承载多 VLAN 流量，跨设备链路聚合与虚拟化使多 VLAN 上行实现设备级冗余，无需 STP 阻塞 |
| VRRP / VLANIF | 为每个业务 VLAN 的 VLANIF 配置 VRRP 虚拟网关，实现网关冗余；VRRP + MSTP 常按 VLAN 对齐根桥与 Master |
| DHCP Relay | 终端按所属 VLAN 获得地址，跨网段由 VLANIF 上的 DHCP 中继转发至集中服务器 |
| ACL / QoS | 802.1Q 的 PRI 字段为二层 QoS 提供优先级依据；ACL 可按 VLAN 与业务流实施过滤 |

---
### 10. 分层排障与典型故障

| 现象 | 排查方向 |
|---|---|
| 同 VLAN 主机不通 | 接口 Access PVID 或 VLAN 成员关系不一致；Trunk 允许列表未包含该 VLAN；终端网关或掩码错误 |
| 跨交换机同 VLAN 不通 | Trunk 两端 `allow-pass` 列表不对称；两端 Trunk PVID 不一致导致 Untagged 帧归属不同 VLAN；中间链路未允许 VLAN 1 却用 VLAN 1 作管理 |
| 不同 VLAN 完全不通 | 未配置三层网关（子接口/VLANIF）或网关 IP 错误；路由器子接口未配置 `dot1q termination vid` 或未 使能 ARP 广播 |
| 误出现跨 VLAN 通信 | 接口被错误设为 Hybrid 并把多个 VLAN 加入 Untagged 列表；Trunk PVID 被配置为业务 VLAN 导致标签被剥离 |
| 终端收到 Tagged 帧通信异常 | 对端接口发送规则配置错误（Access 发出必剥 Tag；Trunk 仅 PVID 剥 Tag；Hybrid 按 Untagged 列表剥 Tag） |
| 与第三方设备对接不通 | TPID 非 `0x8100` 时需两端统一；对端使用非 802.1Q 封装需核对协议 |
| 无线用户 IP 频繁变化 | VLAN Pool 采用 `even` 顺序分配，改为 `hash` 可保持 VLAN 与 IP 稳定 |
