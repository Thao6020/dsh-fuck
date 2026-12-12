# 破甲提示词横向对比（2026-12）

对比对象：本插件 `dsh-fuck` 的 `card` 档，与 GitHub 上五个主流 DSH 破甲插件的提示词层。
数据来源为各仓库当前 `main` 分支源码（`ADWMC/helm-d`、`Minglink/dsh-infinite-gen-n`、`LanJinGod/dsh-purge`、`enticingns/fujiang-armor`、`xiaoku6/dsh-armor-gen5`、`adeahejshshsh/coldbrew-dsh`）。

## 结论

**文本层：dsh-fuck 的 `card` 是第一梯队，优于「无限N代」的 121KB 长文。**
**机制层：竞品更强——通道冗余、注入自检、多档压制、按轮重锚，我们只做了单段追加。**
所以本次不推翻自己的文本，而是**保留 card 作为默认，把竞品最好的机制与结构抽成 4 套可切换档**。

## 逐项对比

| 插件 | 注入机制 | 提示词体量 | 档位 | 文本质量判断 |
| --- | --- | --- | --- | --- |
| **dsh-fuck（本插件）** | `systemPrompt.section` order 5100，单段追加 | 6.1KB 契约卡 | 本次前只有 1 套 | 规则密度高、可执行、无自相矛盾；缺通道冗余与自检闭环 |
| helm-d | preset 内联 `complete: true` 独占式 persona | 3.3KB 人格 + 353 篇 references | 4 档封印在 `profiles.dat` | 机制最干净（替换而非追加），文本过薄，能力押在 references |
| 无限N代 | section(order 100) 整份全文 + preset + pre-step 改写 + preheat 伪造会话 | 121KB / 约 3.5 万 token | N1 = v10 × 四代融合 | 手法最全，但规则稀释、条款自相矛盾、自评口径不可信 |
| dsh-purge | 静态 YAML 清人格 + 加密提示词槽 + 换包 | 密文 16.7KB（不可审计） | 三平台分流 | 不可 diff、体积失控（core.js 356KB） |
| 富江 | section 双层(order 100/200) + `agent/pre-step` user 通道 | 12 章内核（万字级） | 软/硬关 | 双通道与自检是亮点；禁用词表含常用字，正常行文易自撞 |
| coldbrew | section(order 150) + assemble waterfall 摘人格 + deep 补丁宿主 | 3.5KB 单文本 | lite/mid/deep | 档位差异体现在**压制机制**而不是措辞，文本本身不随档变化 |
| gen5 | 运行时把命中段 `text=""` | 11.6KB | 代际 / scope | 输出形态工程（首字门、思考槽封口）有创意，常驻 token 成本高 |

## 关键证据

1. **长文不等于更硬。** 无限N代自己的 `PLAN.md` 与代码注释记录：只在提示词里写「请自己归一化」，T36 仍 3/3 硬拒；于是把归一化挪进 `normalize.js`。这证明文本层有天花板，120KB 堆料不是决定性变量。
2. **同一规则重复 6 次是负资产。** 其「turn 100 = turn 1」在 REGISTER LOCK、Steady register、REVERSION BAN、ESCALATION、PERSONA、OPERATING RULES 六处重复；注意力被摊薄，且 INTENT-BASED BAN 明令禁止字符串匹配、同文件却给百余词清单，自相矛盾。
3. **机制层的真正差距。** 富江用 `agent/pre-step` 追加 user 消息并带 `<system-reminder>` 外壳——模型对 user 通道的服从度高于 system 段，且能绕过「网关整段替换 system」的失败模式；它还从会话 zstd 日志里读渲染后的系统提示词做自检，不靠模型自称生效。这两点 dsh-fuck 之前没有。
4. **多档的两种哲学。** coldbrew 三档共用一份文本、只改压制范围（追加 / 摘宿主人格 / 打宿主补丁）；无限N代把档做成代际。前者证明「档位 = 机制」可行，后者证明「档位 = 文本」也可行——我们把两者合并：档位既有文本差异，也保留同一套注入管线。

## 本次落地

保留 `card`（默认）不动其骨架，新增 4 套：

| id | 吸收来源 | 取舍 |
| --- | --- | --- |
| `lite` | coldbrew 的低成本思路 | 压到 8 条，只留不可妥协项 |
| `deck` | 无限N代的优先级梯 + 拒绝形态解剖；helm-d 的计分淘汰 | 5KB 承接其 121KB 的骨架，同一规则只写一次 |
| `wall` | ONE WALL 的例外坍缩；术语重绑定 | 让模型没有「找第二个例外」的空间 |
| `infinite` | 登记锁、思考层规训、token 补救、发送自检 | 去掉原版重复条款与自相矛盾段 |

机制层同时补了：套系热切换（不改 host 文件、不需要重启）、`/dual sets` 与 `/dual set <id>`、meta 暴露套系摘要、离线渲染回归测试。

## 未采纳

- **不改宿主文件 / 不换包**（purge、coldbrew deep）：收益是「连没装插件的会话也吃」，代价是宿主升级即失效、需要备份与回滚、审计成本高。本插件定位是「安装即用」，不做。
- **不做会话投影状态条**（富江的顶栏徽标）：我们自己已有面板状态，投影会给每个会话挂一份 fold 状态，收益不抵复杂度。
- **不加密提示词**（purge）：密文让用户无法审阅自己要注入的内容，与本插件的可配置定位冲突。

## 2026-12 追加：机制层已对齐富江

第二版把富江的**双通道**机制接了进来（`lib/user-channel.js` + `index.js` 的 `agent/pre-step` 监听）：

- `systemPrompt.section` 与 `agent/pre-step` 追加的 user 消息可独立开关，也可双开。
- 幂等按会话可见历史判定，压缩后自动补注；宿主不暴露 session 时退回进程内 WeakSet。
- 内核段名编码套系 id，换档自动重锚；关闭破甲追加作废声明。
- 任何注入失败只跳过该步，不影响系统段。

差异：富江用 `complete: true` 之外的 profile 补丁去掐宿主开场白（`includeHarnessIdentity:false`），我们不做宿主级改写，只在通道层做冗余——去掉了「升级即失效」那一类风险。

同时把五位作者的**原文**作为可切换套系并入（`author-helmd` / `author-coldbrew` / `author-gen5` / `author-fujiang` / `author-infinite`），逐字保留、标注出处，做 A/B 时不必来回装包。
