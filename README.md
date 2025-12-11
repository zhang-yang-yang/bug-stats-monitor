# Bug统计实时监控系统

一个用于实时监控Git仓库中测试报告Bug数量的Web应用程序。

## 功能特点

- 从GitLab仓库自动获取测试报告
- 支持Excel和文本格式的测试报告
- 每个模块独立的版本选择器
- 实时更新Bug统计数据
- 手动刷新和自动定时刷新
- 错误处理和用户提示

## 如何配置真实的Git API调用

### 1. 获取GitLab访问令牌（仅私有仓库需要）

**注意：如果您的GitLab仓库是公开的，可以跳过此步骤，不需要访问令牌。**

对于私有仓库：
1. 登录到您的GitLab服务器
2. 点击右上角的用户头像 -> **Settings** -> **Access Tokens**
3. 输入令牌名称（例如：bug-stats-monitor）
4. 选择过期时间
5. 勾选以下权限：
   - `read_api`（读取API权限）
   - `read_repository`（读取仓库权限）
6. 点击**Create personal access token**
7. 保存生成的访问令牌，稍后将用于配置

### 2. 修改配置文件

编辑 `script.js` 文件中的 `CONFIG` 对象：

```javascript
const CONFIG = {
    // GitLab仓库配置 - 用户需要根据实际情况修改
    gitLabBaseUrl: 'https://192.168.1.152:16380', // GitLab服务器地址
    gitLabToken: 'YOUR_ACCESS_TOKEN', // 私有仓库：替换为您的GitLab个人访问令牌
                                      // 公开仓库：可以留空 ''
    projectPath: 'zhangyangyang/cas6-test', // 项目路径
    
    // 测试报告配置
    testReportsPath: 'test-reports/', // 测试报告在仓库中的路径
    fileExtension: '.xlsx', // 测试报告文件扩展名
    
    // 实时更新间隔（毫秒）
    updateInterval: 60000, // 1分钟
    
    // 版本信息 - 可以从git标签或分支动态获取
    versions: ['v1.0.0', 'v1.1.0', 'v2.0.0', 'v2.1.0']
};
```

### 3. 配置测试报告格式

#### 3.1 文本格式测试报告

文本格式的测试报告需要包含Bug数量信息，支持以下格式：

```
剩余Bug: 15
```

```
Bug数量: 15
```

```
Total Bugs: 15
```

#### 3.2 Excel格式测试报告

Excel格式的测试报告需要在第一个工作表中包含Bug数量信息，支持以下列名：

- `Bug数量`
- `剩余Bug`
- `Total Bugs`

### 4. 目录结构

确保您的Git仓库中测试报告的目录结构如下：

```
test-reports/
  ├── v1.0.0/
  │   ├── module1.xlsx
  │   ├── module2.xlsx
  │   └── ...
  ├── v1.1.0/
  │   ├── module1.xlsx
  │   ├── module2.xlsx
  │   └── ...
  └── ...
```

## 如何运行

1. 启动HTTP服务器：

```bash
python -m http.server 8081
```

2. 在浏览器中访问：

```
http://localhost:8081
```

## 故障排除

### 1. 401 Unauthorized错误

- 对于私有仓库：检查GitLab访问令牌是否正确，权限是否足够（read_api, read_repository）
- 对于公开仓库：检查是否错误地提供了无效的访问令牌
- 检查GitLab服务器地址是否正确

### 2. 404 Not Found错误

- 检查测试报告路径是否正确
- 确保仓库中存在指定版本的测试报告
- 检查模块名称是否与文件名匹配（不包括扩展名）

### 3. 无法解析测试报告

- 检查测试报告格式是否符合要求
- 对于Excel文件，确保第一工作表中包含正确的列名
- 检查文件扩展名是否与配置一致

## 技术说明

- 使用原生JavaScript实现
- 使用GitLab API v4获取仓库数据
- 使用SheetJS库解析Excel文件
- 支持Chrome、Firefox、Safari等现代浏览器

## 安全注意事项

- **私有仓库**：不要将GitLab访问令牌提交到版本控制系统，定期更新访问令牌以提高安全性
- **公开仓库**：建议不要使用访问令牌，以减少安全风险
- 确保GitLab服务器的访问控制设置正确
- 考虑使用环境变量或其他安全方式存储访问令牌（仅私有仓库）

## License

MIT