---
title: M-LAG
pubDate: 2026-12-25
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, VLAN, IPv6, Eth-Trunk]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/m-lag.md"
---

### 1. 产生背景与协议定位

M-LAG（Multichassis Link Aggregation Group，跨设备链路聚合组）让一台接入设备或主机通过两条或多条链路分别连接到两台独立的 M-LAG 成员交换机，对外呈现为与**一台**逻辑设备建立 Eth-Trunk，从而把链路可靠性从单板级提升到设备级，并支持双活负载分担或主备保护。

与堆叠把多台设备融合为单一控制平面不同，M-LAG 的两台成员设备**控制平面完全独立、各自转发**，仅通过 peer-link 同步表项与状态、通过 DAD 链路检测双主。这一架构使故障域彼此隔离，且两台设备可逐台独立升级，流量仅秒级中断，因此在数据中心 Leaf/Spine 与园区双归接入中成为推荐的可靠性方案。

| 维度 | 堆叠 / CSS | M-LAG（推荐） |
|---|---|---|
| 控制面 | 集中，故障可能扩散至成员设备 | 独立，故障域隔离 |
| 转发性能 | Master 控制面管理所有成员转发，CPU 负荷加重 | 成员独立转发，CPU 载荷不变 |
| 配置复杂度 | 简单（逻辑单台设备） | 一般（两台独立配置，需一致性检查） |
| 升级中断 | 快速升级典型 20 秒～1 分钟，整系统重启可达数分钟 | 逐台独立升级，流量秒级中断 |
| 网络设计 | 逻辑单节点 | 逻辑双节点，相对复杂 |
| 适用 | 维护简单、对升级中断无严格要求 | 高可靠、对升级中断时间敏感 |

---
### 2. 核心概念

| 概念 | 说明 |
|---|---|
| DFS Group | 动态交换服务组，用于 M-LAG 设备配对及接口状态、表项同步；配对后协商出 Master 主设备与 Backup 备设备 |
| peer-link | 两台 M-LAG 设备之间的直连链路，承载协议报文、表项同步报文并转发部分流量；接口默认加入所有 VLAN 与 BD |
| DAD link | 双主检测链路（心跳链路），三层互通链路，仅在 DFS Group 配对失败或 peer-link 故障时用于检测双主；正常不参与转发 |
| M-LAG 成员接口 | 两台设备上连接用户侧设备或主机的 Eth-Trunk 接口，实现跨设备链路聚合 |
| 孤立端口 | 未加入任何 M-LAG 成员口的端口 |
| 保留端口 | peer-link 故障、M-LAG 分裂时不被置为 Error-Down 的端口；缺省仅管理网口与 peer-link 接口为保留口，其他端口可用 `m-lag unpaired-port reserved` 配置 |
| 工作模式 | 双活模式（两条链路负载分担）与主备模式（仅适用于服务器主备网卡接入，两条链路备份保护） |

---
### 3. 建立过程（双活模式五步）

1. **DFS Group 配对**：两端通过 peer-link 互发 DFS Group Hello 报文，编号相同则配对成功；
2. **DFS Group 协商主备**：互发设备信息报文，先比较 DFS Group 优先级（高者为主），相同则比较系统 MAC（**小者**为主）；
3. **M-LAG 成员接口协商主备**：通过 peer-link 同步成员口配置，初始时成员口主备与设备主备一致；其他场景下，**先由 Down 变 Up 的成员口成为主成员口**，对端为备成员口，且主备状态**默认不回切**；
4. **双主检测**：两端通过 DAD 链路按 **1 秒**周期互发检测报文；一旦感知 peer-link 故障，在双主检测延时（缺省 **3 秒**）后按 **200 ms** 周期连发 3 个报文加速检测，防止误触发 Error-Down；
5. **表项同步**：正常工作后经 peer-link 实时同步 MAC、ARP、ND 表项及成员口状态，任一台故障均不影响流量转发。

**主备模式**的五步流程与双活模式相同，区别仅在成员口主备选举依据：设备根据服务器主网卡发出的**选主报文**（支持 ARP、ND、IGMP、DHCP，V300R023C00 起支持 MLD）选举主成员口，与主网卡相连者为主、与备网卡相连者为备。为使相关报文上送 CPU，须按报文类型预先使能 IGMP Snooping、DHCP、MLD Snooping，或在二层透传/二层网关场景使能 ARP 二层代答、ARP 广播抑制或 NS 组播抑制。主网卡故障时备成员口自动升主；主网卡恢复后是否回切取决于其是否重新发送选主报文。

---
### 4. DAD 链路部署方案

| 部署方式 | 建议 | 关键约束 |
|---|---|---|
| 单独心跳线（独立三层链路） | **推荐使用** | 建议用三层主接口；若用 VLANIF，必须保证 peer-link 不允许通过该 VLAN，否则会产生环路或 MAC 漂移；DAD 接口须配置为保留口以免 peer-link 故障时被 Error-Down |
| 管理网口作为 DAD | 不推荐 | 需部署独立管理网 |
| 业务接口作为 DAD | 不推荐 | 需关闭二次故障增强功能（不配置 双主检测对端地址配置），否则 peer-link 故障时一端业务口被 Error-Down 引发震荡 |

DAD 链路在推荐组网中通常与上行三层逃生链路共用物理链路，但**不可复用 peer-link 链路**；且必须配置为保留口。

---
### 5. 防环机制与破环协议

#### 5.1 单向隔离机制

M-LAG 自身具备防环能力：正常情况下接入设备或网络侧到达 M-LAG 的单播流量优先本地转发，peer-link 一般不转发数据流量。当通过 peer-link 向对端泛洪二层（单播/组播/广播）及三层组播流量时，系统在 **peer-link 口 → M-LAG 成员口**方向设置**单向隔离**，从 peer-link 进入的流量不会再从 M-LAG 成员口转发出去，从而杜绝环路。

单向隔离生效前提是：两端通过同步报文判断接入设备为**双活接入**，此时系统自动下发对应 M-LAG 成员口的端口隔离配置（无需手工配置）；若接入设备单归接入，或 M-LAG 工作在主备模式，则**不下发**单向隔离。本端成员口 Down 时，经 peer-link 通知对端把相应成员口从隔离组清除。注意单向隔离对二层流量与三层组播生效，**对三层单播不生效**。

#### 5.2 V-STP 与 V-VBST

为与传统 STP 网络对接，M-LAG 两台设备需对外呈现为一台设备进行生成树计算：

- **V-STP**：把两台设备的 STP 虚拟成一台设备的 STP，主备协商成功后同步桥 MAC 与实例优先级，备设备使用主设备的桥 MAC 与优先级计算并收发报文，**peer-link 不参与 STP 计算**，适用于与传统 STP 网络对接、多级 M-LAG 互联及 M-LAG 设备作非根桥场景；
- **V-VBST**：同理虚拟化 VBST，适用于与 PVST/VBST 网络对接、需要按 VLAN 计算生成树的场景。

典型防环部署还包括：两台 Spine 均配为 STP 根并启用根保护、M-LAG 成员设相同桥 MAC、TC BPDU 保护、连接 Server/FW/LB 的端口设为边缘端口并启用 BPDU 保护、未使用物理口 STP Cost 设为 10000、peer-link 与所有链路不允许通过 VLAN 1。

---
### 6. 配置一致性检查

由于 M-LAG 逻辑上是一个二层节点，两端部分配置必须一致、部分必须不一致。手工比对效率低且易错，M-LAG 提供自动配置一致性检查，将配置分为两类：

| 类别 | 影响 | strict（严格模式） | loose（松散模式） |
|---|---|---|---|
| Type 1 关键配置 | 不一致会导致成环、状态正常但长时间丢包 | 一端成员口进入 **Error-Down**，并触发告警 | 仅触发告警，不 Error-Down |
| Type 2 一般配置 | 可能导致运行状态异常，影响相对较小 | 触发告警 | 触发告警 |

Type 1 典型项包括 STP/V-STP 是否使能、STP 工作模式、BPDU 保护、VBST 状态、M-LAG 主备模式、成员口 STP 与 Root 保护、LACP 模式及 M-LAG 系统优先级/系统 ID、边缘端口、peer-link STP 与 LACP 模式等；Type 2 包括参与主备选举的报文类型、VLAN 配置等。对 Type 2 可按模块关闭检查或把指定配置加入白名单。

---
### 7. 双活网关与表项同步

M-LAG 双归接入 IP 或 VXLAN 网络时，两台设备同时作为三层网关，成员口对应的 VLANIF/VBDIF 接口必须配置**相同的 IP 地址与 MAC 地址**。ARP/ND 学习过程体现了表项同步的价值：DeviceA 向 Server 发 ARP/ND 请求 → Server 学习 DeviceA 的 IP/MAC 并应答 → 应答报文在 Eth-Trunk 上随机 Hash 可能被送到 DeviceB → DeviceB 学习 Server 的 IP/MAC 并经 peer-link 同步给 DeviceA → 两端 ARP/ND 表项一致，流量经任意一台均可到达 Server。

在 VXLAN 场景中，两台 M-LAG 设备作为 VTEP 时基于 BD 同步 ARP/ND/MAC 表项；故障或单边接入时 Overlay 流量可能需要经 peer-link 绕行，但缺省两台设备间并不建立 VXLAN 隧道，因此需**基于 peer-link 部署 Bypass VXLAN 隧道**（出接口为 peer-link 口）支撑 Overlay 绕行。

---
### 8. 流量转发机制

#### 8.1 双活模式

- **已知单播**：南北向流量在接入侧由两端成员口共同负载分担，按路由表转发至网络侧；东西向二层流量本地优先转发、三层流量经双活网关转发，均不经 peer-link；
- **二层/三层组播**：接入二层网络时必须保证发往 M-LAG 的流量只有一份，靠 peer-link 与成员口间的单向隔离防止重复泛洪；接入三层网络时需支持二三层组播混跑，网络侧组播按**组播组地址最后一位奇偶**分担——奇数由主成员口设备转发、偶数由备成员口设备转发；单链路上行时，需独立三层链路或仅含 peer-link 的 VLANIF 将组播报文绕至主成员口设备；
- **广播**：保证从跨设备 Eth-Trunk 发出的广播仅一份，依赖单向隔离避免向双归接入设备发送双份。

#### 8.2 主备模式

正常时仅主成员口转发流量；网络侧到达备成员口设备的单播流量经 peer-link 绕行到主成员口设备再转发给服务器。二层网络组播只有主成员口设备可转发，备成员口设备收到的流量经 peer-link 绕行；三层网络组播中备成员口出方向直接丢弃。主备模式下不下发单向隔离，广播流量虽会经 peer-link 到达备成员口发给服务器备网卡，但备网卡不处理，因此不会成环。

---
### 9. 故障与恢复机制

| 故障场景 | 双活模式处理 | 恢复行为 |
|---|---|---|
| 上行链路故障 | 经 peer-link 把流量绕到对端上行；三层场景需配置独立三层逃生链路，否则到达 Master 的上行流量无法经 peer-link 抵达 Backup | 上行恢复后流量恢复本地转发 |
| 下行成员口故障 | 备成员口升主，双归变单归；主设备不清除已学 MAC，直接刷新出端口指向 peer-link，避免未知单播泛洪；部分平台对 ARP/ND/路由表项申请备份 FRR 资源形成指向 peer-link 的主备路径；组播不再按奇偶分担，全部由 Up 侧成员口转发 | 成员口恢复后 MAC 出端口由 peer-link 切回成员口；**成员口主备默认不回切**，原主恢复后为备 |
| M-LAG 设备故障 | 主设备故障 → 备升主；备设备故障 → 主备状态不变；双归变单归 | peer-link 先 UP、DFS 重新协商、成员口恢复 UP，流量恢复负载分担；原主恢复后仍为主，原备恢复后仍为备 |
| DAD 心跳故障 | 无法双主检测，一旦 peer-link 同时故障会出现双主与丢包 | 恢复后产生心跳故障恢复告警 |
| peer-link 故障（心跳正常） | 双主检测延时（缺省 3 秒）后触发一端设备除逻辑口、管理网口与 peer-link 外的端口 **Error-Down**，仅保证另一端正常转发 | 成员口默认 **240 秒**后自动恢复，其他接口立即恢复；若开启逻辑口 Error-Down，VLANIF/VBDIF/LoopBack 在 DFS 配对成功后延迟 6 秒恢复（叠加接口自身延时 Up 时间） |

**peer-link 故障触发哪一端 Error-Down 的判定顺序**：① 上行口全部 Down 的一端（对端存在 Up 上行口）；② 框式设备中 peer-link 接口所在接口板全部故障的一端；③ 带宽通量差值更大的一端（每 10 秒统计一次，差值 = 上次统计值 − 触发时统计值，负值按 0 处理，均不含 peer-link）；④ 其他场景对 M-LAG 备设备触发。建议将承载上行流量的接口显式配置为上行链路接口，框式设备 peer-link 跨板部署。

**二次故障**指 peer-link 故障后仍处于正常工作的设备再发生上行或下行故障，配置独立三层逃生链路与保留口可降低二次故障影响。

---
### 10. 组网规划与典型部署

推荐两层 Spine + Server Leaf 架构，并以三层方式对接 PE/Core：

- **Spine**：两台 Spine 组 M-LAG，跨板/跨子卡创建 Eth-Trunk 作 peer-link，部署双活网关；与 PE 采用口字型或交叉型三层对接（静态/OSPF/BGP）；部署独立三层链路同时作为上行备份与 DAD，并设为保留口；
- **Server Leaf**：与 Spine 的 M-LAG 交叉互联（跨设备跨板）；服务器双归接入 Leaf，网卡负载分担模式对应 M-LAG 双活，主备模式时 Leaf 侧互联口不配 M-LAG 口而把物理口加入 VLAN；服务器主备网卡建议配置故障恢复后不抢占或延迟抢占；
- **DCI Leaf**：用 M-LAG 对接 Spine、用 VXLAN 与备份 DC 互通实现 L2，DC 间三层互通用双活网关 + 静态路由下一跳 + BGP EVPN 发布；
- **FW / LB**：旁挂 Spine，以 Eth-Trunk 与 Spine M-LAG 对接，静态路由互通（不支持动态路由协议）；
- **ID 与芯片规划**：Eth-Trunk 最小 ID 给 peer-link（如 Eth-Trunk 0），次小给上行、较大给下行，M-LAG ID 与 Eth-Trunk ID 保持一致；双芯片设备（如 CE6881/CE6863 系列）的 peer-link 与上行口须**跨芯片部署**。

---
### 11. 分层排障与 Causation 字段

组建失败时 DFS Group 与 M-LAG 状态信息 的 `Causation` 字段直接给出原因：

| Causation | 含义与处理 |
|---|---|
| NOPEERLINK | 未配置 peer-link，需在 Eth-Trunk 下配置 peer-link |
| NOADDRESS | DFS Group 未绑定地址或双主检测 IP 不互通，检查 双主检测源地址配置 与两端 ping 连通性 |
| SAMEMAC | 两端系统 MAC 相同，诊断视图执行 `reset system-mac` |
| TYPEMISMATCH | 绑定的源地址类型不同，须同为 IPv4 或同为 IPv6 |
| TIMEOUT / DETECT | 协议报文超时或收不到设备信息报文，排查链路拥塞与 CPU 过高 |
| PEERLINKDOWN | peer-link 链路 Down，检查 Eth-Trunk 与物理成员口 |
| AUTHENTICATION FAILED / NOAUTHENTICATION | 认证密码不一致或未配置，统一 HMAC-SHA256 认证 |
| VERSIONMISMATCH / DEVICETYPEMISMATCH | 版本或设备类型不匹配，统一后重试 |
| PEERLINKTYPEMISMATCH | 两端 peer-link 类型不一致，须同为物理或同为 virtual peer-link |

其他常见故障：成员口 Error-Down 检查 Type 1 一致性检查与 peer-link 状态；组播异常检查奇偶分担规则、单向隔离与独立三层链路；VXLAN 绕行异常检查 Bypass VXLAN 隧道出接口是否为 peer-link。
