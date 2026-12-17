<a id="rope-init-templates"></a>
# Rope Init 初始化模板

填写初始化模板时，遵守[中文文档写作规则](../../rope-grill/references/content-design.md)。保留协议字段名和枚举值，使用中文说明具体要求。

## `.rope/GLOSSARY.md`

```md
# Glossary

本仓库特有的领域语言。这里只保留唯一的一套 Rope 术语及简短定义；实现契约写入 `.rope/specs/`。

## Language

<!-- 在这里添加已确定项目术语。

**<术语>**:
用一两句话定义。
_Avoid_: <歧义同义词>
-->
```

## `.rope/routes.md`

```md
# Routes

供代理在本仓库定位的导航图，保持精简且有证据。

## Repo Shape

- Source roots:
- Test roots:
- Build/test commands:
- Worktree setup: Unknown   # 幂等准备脚本 / host-managed / Unknown
- Test tiers: Unknown       # quick / full 命令及耗时；可由 rope-shape 推导
- Test policy: Unknown      # fast-iteration | full-at-freeze | Unknown
- E2E entrypoints: Unknown  # 真实入口启动命令、就绪探测与关闭方式；无则写 none

## Common Work Routes

### <区域或流程>

Read first:
- `<路径>`

Verify with:
- `<命令>`

Notes:
- <稳定导航说明>
```

## `.rope/specs/index.md`

```md
# Rope Specs

稳定实现契约和项目编码规则。

## Areas

- `guides/` - 通用思考与验证指南。
- `<area>/` - 分领域实现契约。

## Usage

改代码前读目标区域相关规范。修复缺陷或发现可复用契约后，更新最小相关规范。
```

## `.rope/specs/guides/behavior-matrix.md`

```md
# 行为矩阵指南

- 切片测试在公共边界证明契约承诺的行为，不测试私有实现细节。
- `tasks.md` 的 Behavior Matrix 列出适用路径（主路径、空/无效输入、依赖异常、幂等、边界、兼容性），每行映射到切片或 `e2e.md`。
- 仅将模拟无法证明的真实环境行为写入 `e2e.md`。
```

## `.rope/specs/guides/integration-boundary.md`

```md
# 集成边界指南

- 外部依赖（HTTP、数据库、时钟、文件系统）集中在狭窄端口，测试替换端口而非模拟内部模块。
- 涉及跨边界改动时，在 `prd.md` Testing Decisions 明确 `Seams under test` 与真实环境验证分工。
```

<a id="agent-doc-block"></a>
## 代理指令区块

```md
## Rope

本仓库使用 `.rope/` 作为本地代理知识层。

开展 shape 或实现前：
- 读取 `.rope/GLOSSARY.md` 了解项目语言；rope-clear 迁移前读取旧 `.rope/CONTEXT.md`。
- 读取 `.rope/routes.md` 了解导航。
- 改代码前读取相关 `.rope/specs/`。
- 改架构前读取相关 `.rope/adr/`。
- 外部或平台事实读取引用的 `.rope/research/`。
- 需要代码上下文时，先读相关 `.rope/specs/` / `.rope/adr/` / `.rope/research/`，不要只靠文件名或 grep 结果推断架构。
- 完成代码变更后，若沉淀出可复用架构规则、adapter 契约、配置契约、部署约束或踩坑修复，更新最小相关 `.rope/specs/` / `.rope/adr/` / `.rope/research/` 后再收尾。
- 除非用户另有要求，本地工作记在 `.rope/issues/`。
```
