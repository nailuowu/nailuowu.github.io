---
title: VRRP协议
pubDate: 2026-12-25
category: 华为 Datacom
tags: [理论笔记, 华为, VLAN, MSTP, IPv6, Eth-Trunk, VRRP]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/vrrp协议.md"
---

### 1. 产生背景与协议定位

#### 1.1 单网关的脆弱性与多网关的冲突

局域网终端通常把默认网关指向一台出口路由器。这台设备一旦故障，本网段所有主机访问外部网络的流量立即中断。为消除单点故障，直观的思路是部署多台网关，但立刻遇到两个矛盾：终端只能配置一个默认网关地址，若多台网关各用不同 IP，终端无法在故障后自动切换；若多台网关共用同一网关 IP，又会引发 IP 地址冲突与 ARP 表项震荡。

VRRP（Virtual Router Redundancy Protocol，虚拟路由器冗余协议）用「逻辑抽象」化解了这一矛盾：把多台运行 VRRP 的路由器接口联合虚拟成**一台虚拟路由器**，对外呈现统一的虚拟 IP 与虚拟 MAC。终端只需把虚拟 IP 设为默认网关；正常时由组内一台 Master 承担转发，Master 故障时由 Backup 按协议规则接管，终端无需修改任何配置，也感知不到网关设备的更替。

#### 1.2 协议定位与版本

VRRP 是 IETF 定义的第一跳冗余协议（FHRP），运行在局域网的同一广播域内，解决的是**网关可用性**而非广域路径冗余。它不参与路由计算，也不改变数据转发路径，只决定「由哪台设备持有网关身份」。

| 版本 | 支持网络层 | 认证能力 | 说明 |
|---|---|---|---|
| VRRPv2（RFC 5798 前身 RFC 3768） | 仅 IPv4 | 不认证、明文密码、MD5 | 报文中含 Auth Type 与 Authentication Data 字段 |
| VRRPv3（RFC 5798） | IPv4 与 IPv6 | 仅不认证（依赖 IPv6 IPSec 等外部安全机制） | 报文头结构变化，取消认证字段；IPv6 使用组播 `FF02::12` |

VRRP 通告封装在 IP 报文中，协议号 112，TTL 必须为 255（用于防止跨网段转发与伪造），IPv4 目的组播地址为 `224.0.0.18`。由于采用组播且 TTL 限制为 255，**VRRP 通告只能在同一个广播域内传播**，因此备份组成员必须处于同一二层网络。

---

### 2. 基本概念与标识体系

| 概念 | 含义与约束 |
|---|---|
| VRRP 路由器 | 在接口上启用 VRRP 的路由器；协议基于接口运行，一台设备的不同接口可加入不同备份组 |
| VRID | 虚拟路由器标识符，同一备份组的所有接口配置相同 VRID，取值范围 1～255 |
| VRRP 备份组 | 由若干协同工作的接口组成、共享同一 VRID 的集合；一个组只虚拟出一台虚拟路由器、只能有一台 Master |
| 虚拟路由器 | 逻辑设备，拥有虚拟 IP 与虚拟 MAC，作为终端的默认网关 |
| 虚拟 IP 地址 | 管理员指定，可配置一个或多个；通常为本网段内未分配给物理接口的空闲地址，与接口 IP 同网段 |
| 虚拟 MAC 地址 | IPv4 场景固定为 `0000-5e00-01xx`，`xx` 为 VRID 的十六进制值；例如 VRID 1 对应 `0000-5e00-0101` |
| Master | 组内唯一转发目的 MAC 为虚拟 MAC 的报文、响应虚拟 IP 的 ARP 请求、周期发送通告的设备 |
| Backup | 监听 Master 通告、随时准备接管；不响应虚拟 IP 的 ARP，丢弃目的 MAC 为虚拟 MAC 或目的 IP 为虚拟 IP 的报文 |
| Priority | 选举依据，取值 0～255，值大者优先；相等时比较接口 IP 地址，大者优先；0 表示 Master 主动退出，255 保留给 IP 地址拥有者且不可手工配置 |
| IP 地址拥有者 | 接口 IP 与虚拟 IP 相同的设备，优先级自动为 255，无需等待定时器即直接成为 Master |

一个容易被忽略的细节：VRRP 通告报文的**源 IP 是 Master 设备接口的真实 IP，而不是虚拟 IP**。这一点决定了 Backup 在收到同优先级通告时可以通过比较源 IP 来决胜。

---

### 3. Advertisement 报文与定时器

#### 3.1 报文字段

VRRP 只有一种报文类型——**Advertisement（通告）报文**，承载了优先级、虚拟 IP 列表与通告间隔等全部协商信息：

| 字段 | 长度 | 含义 |
|---|---:|---|
| Ver / Type | 各 4 bit | 版本号（2 或 3）与报文类型（恒为 1，表示 Advertisement） |
| Virtual Rtr ID | 8 bit | 关联的虚拟路由器标识 VRID |
| Priority | 8 bit | 发送设备的优先级；0 表示退出，255 表示 IP 地址拥有者 |
| Count IP Addrs | 8 bit | 本报文携带的虚拟 IP 地址个数 |
| Auth Type | 8 bit | 认证类型：0 不认证、1 明文、2 MD5（仅 VRRPv2） |
| Adver Int | 8 bit | 通告发送间隔，单位为秒，缺省 1 秒 |
| Checksum | 16 bit | 对 VRRP 报文的校验和 |
| IP Address | 变长 | 一个或多个虚拟 IP 地址，个数由 Count IP Addrs 指明 |
| Authentication Data | 变长 | 认证密码信息（仅 VRRPv2） |

同一备份组内的 VRID、虚拟 IP 列表、通告间隔与认证参数必须完全一致，否则会出现双 Master 或反复震荡。缺省情况下 VRRP 开启 TTL 检查（Check TTL = YES），只接受 TTL 为 255 的通告。

#### 3.2 两个核心定时器与数值推演

| 定时器 | 作用 | 计算与缺省值 |
|---|---|---|
| `ADVER_INTERVAL` | Master 周期发送通告的间隔 | 缺省 1 秒，同组必须一致；配置修改后立即生效 |
| `MASTER_DOWN` | Backup 判定 Master 失效并接管前的等待时间 | `3 × ADVER_INTERVAL + Skew_Time`，其中 `Skew_Time = (256 − Priority) / 256` 秒 |

Skew_Time 的设计有两层用意：一是让优先级更高的 Backup 接管更快；二是错开多台 Backup 同时超时的时刻，降低同时升主引发冲突的概率。以 `ADVER_INTERVAL = 1s` 为例：

| Backup 优先级 | Skew_Time | MASTER_DOWN |
|---:|---:|---:|
| 255（IP 地址拥有者） | 1/256 ≈ 0.004 s | 不适用（直接 Master） |
| 200 | 56/256 ≈ 0.219 s | ≈ 3.219 s |
| 150 | 106/256 ≈ 0.414 s | ≈ 3.414 s |
| 100（缺省） | 156/256 ≈ 0.609 s | ≈ 3.609 s |

可见普通主备切换的收敛时间通常在 3 秒以上；当业务对中断更敏感时，需要借助 BFD 联动把检测压缩到毫秒级。

---

### 4. 状态机与 Master 选举

#### 4.1 三种状态与行为矩阵

| 状态 | 进入条件 | 主要行为 |
|---|---|---|
| Initialize | 创建 VRRP 备份组或接口 Down | 不发送通告、不处理 VRRP 报文；接口 Up 且优先级 < 255 时先转 Backup |
| Master | 优先级 = 255；或 Backup 的 MASTER_DOWN 超时；或收到优先级为 0 / 低于本地的通告（在抢占模式下） | 按 ADVER_INTERVAL 周期发通告；以虚拟 MAC 响应虚拟 IP 的 ARP；转发目的 MAC 为虚拟 MAC 的报文；默认允许 Ping 通虚拟 IP；胜出后发送**免费 ARP** 刷新终端与上游设备的 ARP 缓存 |
| Backup | 接口 Up 且优先级 < 255；或收到优先级更高/相等且源 IP 更大的通告 | 接收 Master 通告并重置 MASTER_DOWN；不响应虚拟 IP 的 ARP；丢弃目的 MAC 为虚拟 MAC 或目的 IP 为虚拟 IP 的报文；不发送通告 |

状态迁移的关键触发逻辑：Backup 收到优先级**相同或更高**的通告时只重置 MASTER_DOWN，**不比较源 IP**；只有处于 Master 状态且收到优先级相同的通告时才比较源 IP，若对端源 IP 更大则退回 Backup。这一非对称设计避免了 Backup 之间因 IP 大小产生无意义的角色抢先。

#### 4.2 四种典型选举推演

1. **高优先级设备先启动，低优先级后启动**：R1（优先级 200）先由 Initialize → Backup → MASTER_DOWN 超时 → Master；R2（优先级 100）后启动进入 Backup，收到 R1 的高优先级通告后持续重置 MASTER_DOWN，稳定保持 Backup。
2. **低优先级设备先启动，高优先级后启动**：R2 先成为 Master 并开始转发；R1 上线后收到优先级 100 的通告，因本地优先级 200 更高且开启抢占，直接切换为 Master 并发送免费 ARP，流量切回 R1。
3. **优先级相等**：双方完成初始化后同时进入 Backup、同时等待 MASTER_DOWN 超时并同时切为 Master；随后互发通告，优先级相同则比较源接口 IP，IP 大者胜出，败者退回 Backup，胜者立即发送免费 ARP 通告虚拟 MAC。
4. **IP 地址拥有者存在**：若 R1 接口 IP 恰为虚拟 IP，其优先级自动为 255，无须等待任何定时器，接口 Up 后直接进入 Master；其他设备收到优先级 255 的通告后保持 Backup。

---

### 5. 主备切换、抢占与回切

#### 5.1 两条故障切换路径

| 切换场景 | 触发条件 | 切换时间 | 机制 |
|---|---|---|---|
| Master 主动退出 | 删除 VRRP 配置、接口主动 shutdown 等 | `Skew_Time`（约 0.2～0.6 s） | Master 发送 **Priority = 0** 的通告，Backup 收到后立即升主，无须等待 MASTER_DOWN |
| Master 或链路故障 | 设备宕机、下行链路中断、通告无法到达 | `3 × ADVER_INTERVAL + Skew_Time`（约 3.2～3.6 s） | Backup 在 MASTER_DOWN 超时后认为 Master 失效，切换为 Master 并发送免费 ARP |

主动退出路径之所以快，是因为优先级 0 被协议明确规定为「释放 Master 角色」信号；而沉默故障下 Backup 无法区分链路抖动与设备宕机，只能靠超时判决。

#### 5.2 抢占模式与延时回切

- **抢占模式（缺省开启）**：Backup 发现 Master 优先级低于自己时立即切换为 Master。优点是高优先级设备恢复后能重新承载业务；缺点是若主设备状态不稳或链路质量差，会导致频繁主备切换，终端与上游 ARP 表反复刷新。
- **非抢占模式**：即使发现更低优先级的 Master，Backup 也保持 Backup，直到当前 Master 完全失效。适用于希望「切换后稳定在新主、避免回切震荡」的场景。

为兼顾可靠与稳定，工程上常配置**抢占延时定时器**：Backup 在满足条件后不立即抢占，而是等待延时超时、确认状态稳定后再升主。开启抢占时的总回切时长为：

`3 × ADVER_INTERVAL + Skew_Time + Delay_Time`

在繁忙或抖动频繁的网络中，应适当增大抢占延时；若与 BFD 联动实现快速切换，则通常让 Master 配置延时抢占、Backup 配置立即抢占，以兼顾故障切换速度与恢复稳定性。

---

### 6. 典型组网与联动机制

#### 6.1 多备份组负载分担

单备份组只有一台 Master，另一台设备长期闲置，资源利用率低。通过创建多个 VRRP 组，让同一台物理设备在不同组中承担不同角色，可实现网关级负载分担与互为备份：

| 设备 | VRID 1（网关 192.168.1.254） | VRID 2（网关 192.168.1.251） |
|---|---|---|
| R1 | Master（优先级 200） | Backup（优先级 100） |
| R2 | Backup（优先级 100） | Master（优先级 200） |

将部分终端的默认网关指向 192.168.1.254、另一部分指向 192.168.1.251，正常时两份流量分别由 R1、R2 承载；任一设备故障时，另一台设备接管两个虚拟 IP，业务不中断。需注意不同备份组的虚拟 IP 不能重复，且同组设备 VRID 必须一致。

#### 6.2 监视上行接口（Track）

若 Master 的上行接口或上行链路故障，而运行 VRRP 的下行接口仍正常，Master 会继续发送通告，Backup 不会接管；但进入 Master 的流量已无法外出，形成**流量黑洞**。配置 `track interface` 后，设备检测到被监视接口 Down 即按设定值降低自身优先级（例如 120 减 30 变为 90，低于 Backup 的 100），由上行正常的 Backup 通过选举成为 Master。

约束：**IP 地址拥有者与 Eth-Trunk 成员口不允许配置 VRRP 监视功能**；若监视 Eth-Trunk，应监视 Eth-Trunk 逻辑接口而非单个成员口。监视对象同样可以是 BFD 会话，以实现对上行链路状态的毫秒级感知。

#### 6.3 与 BFD 联动

VRRP 备份组之间链路故障时，通告无法交互，Backup 须等待 MASTER_DOWN（约 3 秒以上），期间业务流量仍被送往已不可达的 Master 而丢失。将 VRRP 与 BFD 会话绑定后：

1. Master 与 Backup 之间建立 BFD 会话，毫秒级检测通信故障；
2. BFD 会话 Down 时通知 VRRP，常见做法是 Backup 立即提高自身优先级使其超过 Master 并快速抢占，或 Master 主动降低优先级；
3. 故障恢复、BFD 会话 Up 后，新的 Master 降低自身优先级并发送通告，经抢占延时后回切到原 Master。

在普通 BFD 联动中，VRRP 备份组根据 BFD 会话状态调整优先级，再依调整后的优先级判断是否切换；因此「Master 延时抢占 + Backup 立即抢占」是兼顾快速切换与避免震荡的常用组合。

#### 6.4 与 MSTP 联合部署

园区网中 VRRP + MSTP 是经典组合：MSTP 把不同 VLAN 映射到不同生成树实例，阻塞相应冗余链路以消除二层环路并实现 VLAN 级负载分担；VRRP 为每个 VLAN（或 VLAN 对应的网关）建立备份组，使不同 VLAN 的 Master 分布在不同物理设备上。

**核心规划纪律是让 VRRP Master 与对应 MSTI 的根桥位于同一台设备**。例如 Instance 1 承载 VLAN 10、根桥为 SW1，则 VLAN 10 网关的 VRRP Master 也应在 SW1；Instance 2 承载 VLAN 20、根桥为 SW2，则 VLAN 20 网关的 VRRP Master 在 SW2。若根桥与网关错配，流量会先跨阻塞链路绕行再到网关，产生次优路径与额外时延。

---

### 7. 华为 VRP 配置与验证解读

```text
# R1（主设备）：下行接口启用 VRRP，监视上行接口
interface GigabitEthernet0/0/0
 ip address 192.168.1.253 255.255.255.0
 vrrp vrid 1 virtual-ip 192.168.1.254
 vrrp vrid 1 priority 120
 vrrp vrid 1 preempt-mode timer delay 10
 vrrp vrid 1 track interface GigabitEthernet0/0/1 reduced 30
 vrrp vrid 1 track bfd-session 1 increased 40

# R2（备设备）：同 VRID、同虚拟 IP、默认优先级 100
interface GigabitEthernet0/0/0
 ip address 192.168.1.252 255.255.255.0
 vrrp vrid 1 virtual-ip 192.168.1.254

# 验证
display vrrp
display vrrp statistics
display vrrp bfd-session
```

`display vrrp` 输出的关键字段解读：

| 字段 | 含义 |
|---|---|
| `State` | 本设备在备份组中的状态（Master / Backup / Initialize） |
| `Virtual IP` / `Virtual MAC` | 虚拟网关地址与由 VRID 推导的虚拟 MAC |
| `PriorityRun` / `PriorityConfig` | 当前生效优先级 / 配置优先级；两者不同通常说明 Track 或 BFD 已调整优先级 |
| `MasterPriority` / `Master IP` | 当前 Master 的优先级与接口 IP |
| `Preempt` / `Delay Time` | 是否开启抢占及抢占延时秒数 |
| `TimerRun` / `TimerConfig` | 生效与配置的通告间隔 |
| `Check TTL` | TTL 检查开关，缺省为 YES |
| `Track IF` / `Priority reduced` / `IF state` | 监视接口、故障扣减值与当前接口状态 |

---

### 8. 分层排障

| 现象 | 常见原因 | 排查与处置 |
|---|---|---|
| 出现双 Master | 两端不在同一广播域或组播 `224.0.0.18` 被过滤；通告间隔、VRID、认证参数不一致；VRRP 报文 TTL 不为 255 | 检查二层连通与组播策略，核对 `display vrrp` 的 Timer/Auth 参数 |
| 主备频繁切换 | 链路抖动或 CPU 过载导致通告间歇丢失；未配置抢占延时；Track 扣减阈值过于敏感 | 增大抢占延时，检查链路质量与设备负载，调整 Track 扣减值 |
| Master 上行故障但业务不通 | 未配置 `track interface`，或扣减后优先级仍高于 Backup，未触发切换 | 核对 PriorityRun 与 Track 配置，确保故障后低于 Backup 优先级 |
| 终端无法访问虚拟网关 | 虚拟 IP 掩码或网段规划错误；终端网关指向错误；Master 未以虚拟 MAC 响应 ARP | 检查终端 ARP 表中虚拟 IP 对应的 MAC 是否为 `0000-5e00-01xx` |
| 切换时间过长 | 仅依赖 MASTER_DOWN 超时，未联动 BFD；抢占延时设置过大 | 配置 VRRP 与 BFD 联动，合理设置延时 |
| 负载分担不生效 | 只建了一个备份组；不同 VLAN 终端网关未分别指向不同虚拟 IP；VRRP Master 与 MSTP 根桥错配 | 建立多 VRRP 组并交叉设置优先级，对齐根桥与 Master |
| 配置 VRRP 监视失败 | 监视对象为 IP 地址拥有者或 Eth-Trunk 成员口 | 改为监视 Eth-Trunk 逻辑接口或 BFD 会话 |
