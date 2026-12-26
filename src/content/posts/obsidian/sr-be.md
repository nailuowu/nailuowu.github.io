---
title: SR-BE
pubDate: 2026-12-25
category: 华为 Datacom
tags: [理论笔记, 华为, OSPF, BGP, IS-IS, MPLS, LDP, IPv6]
type: note
noteKind: theory
series: Huawei-Datacom/Theory
source: "https://github.com/NarakuEric/narakueric.github.io/blob/main/src/content/posts/obsidian/sr-be.md"
---

### 1. 定位与设计目标

SR-BE（Segment Routing Best Effort）是 Segment Routing 的**尽力而为转发模式**：仅使用**单个 Prefix SID / Node SID** 指导报文沿 IGP 按最短路径转发，支持等价多路径（ECMP），不建立显式隧道、不携带多段 Segment List，也不做带宽预留。它在 SR-MPLS 体系中承担与 LDP 相同的角色——为全网提供基础标签连通性，是替代「LDP + IGP」的简化方案；在 SRv6 体系中则有对应的 **SRv6 BE**（仅用单个业务 SID，正常不含 SRH）。

SR-BE 的价值在于：只需在 IGP 上扩展 SID 分发即可建立基础 LSP，无需 LDP 会话与标签协商，也无需 RSVP-TE 逐跳信令与状态维护，协议面大幅简化；在 SRv6 演进早期，可基于 IPv6 路由可达性快速开通业务，后续再按需为高价值业务叠加 SR Policy。

---
### 2. 建立原理：Prefix SID 与 SRGB 计算

SR-BE LSP 的建立只需两项动作：**标签分配/发布**与**路径计算**，且均由 IGP 完成（基于控制器创建时才额外需要拓扑上报）。

1. 目的节点通过扩展 IGP（OSPF Type 10 Opaque LSA 或 IS-IS TLV 135/236 的 Prefix-SID Sub-TLV）发布自身前缀的 **Prefix SID Index** 与 **SRGB**；
2. 全网每台设备解析该 Index，按「本设备 SRGB 起始值 + Index」计算本地入站标签与指向下一跳的出站标签；
3. 各节点依据 IGP SPF 计算到该前缀的最短路径，生成标签转发表项。

以目的节点 R4 发布 Prefix SID=100 为例，四台设备的 SRGB 分别为 20000～65535、30000～65535、40000～65535、50000～65535，则各节点入站标签依次为 20100、30100、40100、50100，上游的出站标签等于下游的入站标签，形成一条完整 LSP。由于 Prefix SID 全局有效而实际标签值由各节点本地 SRGB 决定，**全网建议统一 SRGB** 以简化排障与跨域互通。

---
### 3. 数据转发流程

SR-MPLS BE 的标签操作与 LDP LSP 一致，遵循 Push / Swap / Pop 三步：

| 动作 | 执行节点 | 处理 |
|---|---|---|
| Push（压入） | 入节点（Ingress） | 在二层头与 IP 头之间插入下游分配的标签（栈顶） |
| Swap（置换） | 中间节点（Transit） | 按标签转发表用下一跳分配的标签替换栈顶标签 |
| Pop（弹出） | 出节点（Egress） | 查表确定出接口后剥离栈顶标签，还原原始 IP 报文移交上层 |

因为栈顶是 Node/Prefix SID，中间节点在转发时若存在多条等价最短路径，可以自然使用 **ECMP 负载分担**，这是相对 RSVP-TE 严格显式路径的一大优势。

---
### 4. 流量引入方式

SR-BE 没有隧道接口，因此不同于 SR-TE 可通过 Tunnel 接口引流，其引流方式主要有三类：

| 方式 | 机制 |
|---|---|
| 隧道策略 | 按隧道优先级顺序选择 SR-BE 隧道承载业务 |
| 静态路由 | 将静态路由的**下一跳**指定为 SR-BE 隧道的目的地址，依据下一跳迭代到 SR-BE LSP |
| 路由下一跳迭代 | BGP 等公网路由根据路由下一跳自动迭代到对应的 SR-BE LSP（L3VPN over SR-BE 场景） |

在 L3VPN over SR-BE 中，转发过程与基于 LDP 的 BGP/MPLS IP VPN 类似：PE 间通过 MP-BGP 交换私网路由，公网隧道由 SR-BE 提供，数据面封装私网标签与 SR-BE 公网标签。SRv6 BE 中则由源 PE 依据 VPN 路由查到目的 VPN SID（如 End.DT4），直接把 IPv6 报文目的地址设为该 SID，依赖 IGP 发布的 Locator 路由尽力而为转发，**正常不添加 SRH**。

---
### 5. 保护机制与能力边界

SR-BE 依赖 IGP 收敛与 **TI-LFA FRR** 提供本地链路/节点保护：IGP 使能 TI-LFA 后，节点基于收敛后拓扑预先计算无环备份路径，故障瞬间切换，再等待 IGP 重收敛。在 L3VPN over SR-BE 尾节点故障时，仍需结合 **VPN FRR**；在 SRv6 BE 中，Anycast FRR 也可通过双归 PE 部署相同 Locator 与 VPN SID 实现尾节点保护，但需静态指定 VPN SID 且受 IGP 优选限制。

| 能力 | SR-BE | SR-TE / SR Policy |
|---|---|---|
| 路径控制 | IGP 最短路径，头端不可强制指定 | 显式编排 Segment List，满足时延/带宽/SRLG 约束 |
| 负载分担 | 天然支持 ECMP | 支持候选路径与带权重 Segment List 分担 |
| 带宽预留 | 不支持 | 控制器可基于带宽与时延算路 |
| 报文开销 | 单层标签（SR-MPLS）或无 SRH（SRv6 BE），开销最低 | 多层标签或 SRH，开销较高 |
| 适用场景 | 全网基础连通、普通业务、Policy 逃生路径 | 高价值业务、SLA 差异化需求 |

---
### 6. 排障

| 现象 | 排查方向 |
|---|---|
| 无 SR-BE LSP 生成 | IGP 未使能 SR；未配置 Prefix SID Index 或 Index 冲突；SRGB 未规划或标签空间不足；IS-IS 未启用 Wide Metric |
| 标签计算不一致 | 各节点 SRGB 不同且未按「本地 SRGB 起点 + Index」核对，确认上游出站标签等于下游入站标签 |
| 有 LSP 但业务不通 | 路由未迭代到 SR-BE（静态路由下一跳或 BGP 下一跳未指向隧道目的地址）；IGP 无到目的前缀的最短路径 |
| 未按预期 ECMP | 最短路径唯一或 ECMP 被策略/哈希限制 |
| 故障收敛慢 | 未使能 TI-LFA FRR 或 IGP 收敛参数过慢 |
