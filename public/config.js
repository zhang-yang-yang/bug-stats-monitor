// config.js - Gitee配置
const CONFIG = {
    // Gitee配置
    GITEE: {
        BASE_URL: 'https://gitee.com', // 直接使用Gitee API地址
        PROJECT_PATH: 'zhang--yang---yang/bug-monitor',
        API_VERSION: 'v5', // API版本
        API_TOKEN: '', // Gitee API令牌不应直接在此处设置，将通过代理服务器提供

        // API 基础路径
        get API_BASE() {
            return `${this.BASE_URL}/api/${this.API_VERSION}`;
        },

        // 项目 API
        get PROJECT_API() {
            // 将仓库路径拆分为所有者和仓库名
            const [owner, repo] = this.PROJECT_PATH.split('/');
            // 分别对所有者和仓库名进行URL编码
            const encodedOwner = encodeURIComponent(owner);
            const encodedRepo = encodeURIComponent(repo);
            // 构造正确的API路径
            return `${this.API_BASE}/repos/${encodedOwner}/${encodedRepo}`;
        }
    },

    // 数据配置
    DATA: {
        // 测试报告存储路径
        TEST_REPORTS_PATH: 'test-reports/',

        // 支持的文件格式
        FILE_EXTENSIONS: ['.xlsx', '.json', '.txt'],

        // 默认文件格式
        DEFAULT_EXTENSION: '.xlsx',

        // 支持的版本
        VERSIONS: [''], // 空字符串表示直接从test-reports文件夹读取

        // 分支
        BRANCH: 'master'
    },

    // 应用配置
    APP: {
        NAME: 'Bug统计监控系统',
        VERSION: '1.0.0',
        REFRESH_INTERVAL: 30000, // 30秒刷新一次
        CACHE_DURATION: 60000   // 缓存1分钟
    }
};

// Gitee工具类
const GiteeUtils = {
    // 获取请求头
    getHeaders() {
        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };

        // 添加API令牌（如果配置了）
        if (CONFIG.GITEE.API_TOKEN) {
            headers['Authorization'] = `token ${CONFIG.GITEE.API_TOKEN}`;
        }

        return headers;
    },

    // 处理API响应
    async handleResponse(response) {
        if (response.ok) {
            try {
                return await response.json();
            } catch (jsonError) {
                console.error('响应不是有效的JSON格式:', jsonError);
                const textResponse = await response.text();
                throw new Error(`响应格式错误: ${textResponse.substring(0, 200)}...`);
            }
        } else {
            let errorMessage = `HTTP ${response.status}: ${response.statusText}`;

            // 尝试获取响应文本以提供更多信息
            try {
                const errorText = await response.text();
                // 移除HTML标签，只保留纯文本内容的前500个字符
                const plainText = errorText.replace(/<[^>]+>/g, '').substring(0, 500);
                if (plainText.trim()) {
                    errorMessage += `\n\n详细信息: ${plainText}...`;
                }
            } catch (textError) {
                console.error('无法获取错误响应文本:', textError);
            }

            // 添加403错误的详细说明
            if (response.status === 403) {
                errorMessage += `\n\n可能的原因：
1. 仓库是私有的，需要API令牌
2. API访问限额已达
3. IP地址被限制访问

解决方案：
1. 在config.js中配置Gitee API令牌
2. 检查仓库是否为公开可访问
3. 稍后重试或更换网络环境`;
            }

            throw new Error(errorMessage);
        }
    },

    // 获取文件列表
    async getFileList(version) {
        // 根据version是否为空来构造正确的路径
        const path = version ? 
            `${CONFIG.DATA.TEST_REPORTS_PATH}${version}` : 
            CONFIG.DATA.TEST_REPORTS_PATH;
        const url = `${CONFIG.GITEE.PROJECT_API}/contents/${encodeURIComponent(path)}?ref=${CONFIG.DATA.BRANCH}`;

        const response = await fetch(url, {
            headers: this.getHeaders()
        });

        const files = await this.handleResponse(response);

        // 过滤出测试报告文件
        // Gitee API返回的文件类型是'file'而不是'blob'
        return files.filter(file =>
            file.type === 'file' &&
            CONFIG.DATA.FILE_EXTENSIONS.some(ext => file.name.endsWith(ext))
        );
    },

    // 获取文件内容
    async getFileContent(filePath) {
        const url = `${CONFIG.GITEE.PROJECT_API}/contents/${encodeURIComponent(filePath)}?ref=${CONFIG.DATA.BRANCH}`;
        const response = await fetch(url, {
            headers: this.getHeaders()
        });

        const data = await this.handleResponse(response);

        // Gitee返回的是Base64编码的内容
        const content = atob(data.content);
        
        // 根据扩展名获取响应格式
        const extension = filePath.split('.').pop().toLowerCase();
        if (['xlsx', 'xls'].includes(extension)) {
            // 将字符串转换为ArrayBuffer
            const buffer = new ArrayBuffer(content.length);
            const view = new Uint8Array(buffer);
            for (let i = 0; i < content.length; i++) {
                view[i] = content.charCodeAt(i);
            }
            return buffer;
        } else {
            return content;
        }
    },

    // 获取仓库信息
    async getRepoInfo() {
        const response = await fetch(CONFIG.GITEE.PROJECT_API, {
            headers: this.getHeaders()
        });

        return await this.handleResponse(response);
    }
};

// �������ú͹���
window.CONFIG = CONFIG;
window.GiteeUtils = GiteeUtils;