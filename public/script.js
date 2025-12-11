// Bug统计监控系统 - 针对特定Excel格式优化
class BugStatsSystem {
    constructor() {
        this.cache = new Map();
        this.modules = [];
        this.updateTimer = null;
        this.isLoading = false;
        this.lastUpdate = null;
        this.ws = null;
        this.wsConnected = false;
        this.init();
        this.initWebSocket();
    }

    async init() {
        this.showLoading(true);
        this.showMessage('info', '📋 Bug统计监控系统初始化中...');

        try {
            this.bindEvents();
            await this.testGiteeConnection();
            await this.loadData();
            this.startAutoUpdate();
        } catch (error) {
            console.error('系统初始化失败:', error);
            this.showMessage('error', '❌ 系统初始化失败！');
            this.enableFallbackMode();
        } finally {
            this.showLoading(false);
        }
    }
    
    initWebSocket() {
        try {
            // 连接WebSocket服务器
            const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const wsUrl = `${wsProtocol}//${window.location.hostname}:8083`;
            this.ws = new WebSocket(wsUrl);
            
            // WebSocket事件处理
            this.ws.onopen = () => {
                console.log('WebSocket连接已建立');
                this.wsConnected = true;
                this.updateWSStatus(true);
                this.showMessage('success', 'WebSocket连接已建立', 2000);
            };
            
            this.ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    this.handleWebSocketMessage(data);
                } catch (error) {
                    console.error('解析WebSocket消息失败:', error);
                    this.showMessage('error', '解析WebSocket消息失败', 3000);
                }
            };
            
            this.ws.onclose = (event) => {
                console.log('WebSocket连接已关闭:', event.code, event.reason);
                this.wsConnected = false;
                this.updateWSStatus(false);
                
                // 显示关闭原因
                if (event.code !== 1000) { // 1000表示正常关闭
                    this.showMessage('warning', `WebSocket连接已关闭: ${event.reason || '未知原因'}`, 3000);
                }
                
                // 尝试重新连接
                setTimeout(() => this.initWebSocket(), 5000);
            };
            
            this.ws.onerror = (error) => {
                console.error('WebSocket错误:', error);
                this.wsConnected = false;
                this.updateWSStatus(false);
                this.showMessage('error', 'WebSocket连接错误', 3000);
            };
        } catch (error) {
            console.error('初始化WebSocket失败:', error);
            this.wsConnected = false;
            this.updateWSStatus(false);
            this.showMessage('error', '初始化WebSocket连接失败', 3000);
        }
    }
    
    handleWebSocketMessage(data) {
        if (data.type === 'stats_update') {
            // 更新统计数据
            this.renderTable(data.stats);
            this.updateStatsSummary(data.stats);
            this.updateLastUpdateTime();
            this.showMessage('success', '🔄 数据已实时更新', 2000);
        } else if (data.type === 'connected') {
            console.log('WebSocket连接成功:', data.message);
        }
    }
    
    updateWSStatus(connected) {
        const wsStatusElement = document.getElementById('ws-status');
        if (wsStatusElement) {
            if (connected) {
                wsStatusElement.className = 'connected';
                wsStatusElement.textContent = 'WebSocket: 已连接';
            } else {
                wsStatusElement.className = 'disconnected';
                wsStatusElement.textContent = 'WebSocket: 断开连接';
            }
        }
    }

    bindEvents() {
        const refreshBtn = document.getElementById('refresh-btn');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                this.loadData();
            });
        }
        
        document.getElementById('start-auto-update-btn')?.addEventListener('click', () => {
            this.startAutoUpdate();
        });
        
        document.getElementById('stop-auto-update-btn')?.addEventListener('click', () => {
            this.stopAutoUpdate();
        });
        
        // 绑定搜索框事件
        const searchInput = document.getElementById('search-input');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                this.filterTable(e.target.value);
            });
        }
        
        // 绑定表格排序事件
        this.bindSortEvents();
    }
    
    bindSortEvents() {
        const tableHeaders = document.querySelectorAll('#bug-stats-table th[data-sort]');
        tableHeaders.forEach(header => {
            header.addEventListener('click', () => {
                const sortField = header.getAttribute('data-sort');
                this.sortTable(sortField);
            });
        });
    }

    async testGiteeConnection() {
        try {
            this.showMessage('info', '🔄 正在连接Gitee仓库...');
            const repoInfo = await GiteeUtils.getRepoInfo();
            this.showMessage('success', `✅ 成功连接到仓库: ${repoInfo.name}`);
            console.log('仓库信息:', repoInfo);
        } catch (error) {
            console.error('Gitee连接失败:', error);
            this.showMessage('error', `❌ Gitee连接失败: ${error.message}`);
            this.enableFallbackMode();
        }
    }

    async loadData(isAutoUpdate = false) {
        if (this.isLoading) return;
        this.isLoading = true;
        this.showLoading(true);

        try {
            console.log('开始加载数据...');
            
            // 读取模块版本信息
            let moduleVersions = {};
            try {
                const versionsResponse = await fetch('module-versions.json');
                if (versionsResponse.ok) {
                    moduleVersions = await versionsResponse.json();
                    console.log('已读取模块版本信息:', moduleVersions);
                    console.log('模块版本数量:', Object.keys(moduleVersions).length);
                } else {
                    console.log('模块版本信息文件不存在或无法访问:', versionsResponse.status);
                }
            } catch (error) {
                console.error('读取模块版本信息失败:', error);
                console.error('错误堆栈:', error.stack);
            }
            
            const allStats = [];
            const loadedVersions = [];
            const failedVersions = [];
            
            console.log('开始加载各版本数据...');
            console.log('配置的版本列表:', CONFIG.DATA.VERSIONS);
            
            for (const version of CONFIG.DATA.VERSIONS) {
                try {
                    console.log(`正在加载版本${version || 'latest'}数据...`);
                    const stats = await this.loadVersionData(version, moduleVersions);
                    console.log(`版本${version || 'latest'}数据加载完成，共${stats.length}个模块`);
                    allStats.push(...stats);
                    loadedVersions.push(version);
                } catch (error) {
                    console.error(`加载版本${version}数据失败:`, error);
                    console.error('错误堆栈:', error.stack);
                    failedVersions.push(version);
                }
            }

            if (allStats.length === 0) {
                // 如果所有版本都加载失败
                if (failedVersions.length > 0) {
                    throw new Error(`无法加载任何版本的测试报告数据。失败的版本: ${failedVersions.join(', ')}`);
                } else {
                    throw new Error('没有找到任何测试报告数据');
                }
            }

            this.renderTable(allStats);
            this.updateLastUpdateTime();
            this.updateStatsSummary(allStats);
            
            // 显示加载结果
            const message = `✅ 成功加载 ${allStats.length} 个测试报告数据`;
            if (failedVersions.length > 0) {
                this.showMessage('warning', `${message} (部分版本加载失败: ${failedVersions.join(', ')})`);
            } else {
                this.showMessage('success', message);
            }
            
        } catch (error) {
            console.error('加载数据失败:', error);
            this.showMessage('error', `❌ 加载数据失败: ${error.message}`);
            this.showEmptyState();
        } finally {
            this.isLoading = false;
            this.showLoading(false);
        }
    }

    async loadVersionData(version, moduleVersions = {}) {
        const cacheKey = `version-${version}`;
        const now = Date.now();

        // 检查缓存
        if (this.cache.has(cacheKey)) {
            const cached = this.cache.get(cacheKey);
            if (now - cached.timestamp < CONFIG.APP.CACHE_DURATION) {
                return cached.data;
            }
        }

        try {
            // 获取指定版本的测试报告文件列表
            console.log(`从Gitee获取版本${version || 'latest'}的测试报告文件列表...`);
            const files = await GiteeUtils.getFileList(version);

            if (!files || files.length === 0) {
                console.log(`未找到版本${version || 'latest'}的测试报告文件`);
                return [];
            }

            const stats = [];

            // 处理每个测试报告文件
            for (const file of files) {
                console.log(`获取测试报告文件: ${file.name}`);
                
                // 根据version参数构造正确的文件路径
                const filePath = version ? 
                    `${CONFIG.DATA.TEST_REPORTS_PATH}${version}/${file.name}` : 
                    `${CONFIG.DATA.TEST_REPORTS_PATH}${file.name}`;
                    
                // 获取文件内容
                const content = await GiteeUtils.getFileContent(filePath);
                
                // 解析Excel文件获取bug统计
                const bugStats = this.parseExcelReport(content, file.name);
                
                // 从文件名提取模块名
                const moduleName = this.extractModuleName(file.name);
                
                // 从Excel报告中获取版本信息，如果没有则使用默认版本
                let moduleVersion = version;
                if (moduleVersions && moduleVersions[moduleName]) {
                    moduleVersion = moduleVersions[moduleName];
                }
                
                // 添加到统计数据
                stats.push({
                    module: moduleName,
                    version: moduleVersion,
                    bugs: bugStats.failedCount,
                    total: bugStats.totalCount,
                    passed: bugStats.passedCount,
                    blocked: bugStats.blockedCount,
                    skipped: bugStats.skippedCount,
                    timestamp: file.updated_at,
                    fileName: file.name,
                    reportDate: bugStats.reportDate || new Date(file.updated_at).toISOString().split('T')[0]
                });
            }

            // 缓存结果
            this.cache.set(cacheKey, {
                data: stats,
                timestamp: now
            });

            return stats;
        } catch (error) {
            console.error(`获取或解析测试报告失败:`, error);
            throw error; // 重新抛出错误，让上层处理
        }
    }

    // 从文件名提取模块名
    extractModuleName(fileName) {
        // 移除文件扩展名
        const nameWithoutExt = fileName.replace(/\.[^.]+$/, '');
        
        // 如果文件名包含"模块"，提取模块名
        if (nameWithoutExt.includes('模块')) {
            return nameWithoutExt;
        }
        
        // 否则返回文件名（去掉下划线和连字符）
        return nameWithoutExt.replace(/[-_]/g, ' ');
    }

    // 专门解析您的Excel格式
    parseExcelReport(content, fileName) {
        if (typeof XLSX === 'undefined') {
            console.warn(`XLSX库未加载，无法解析Excel文件: ${fileName}`);
            return this.getEmptyStats();
        }

        try {
            if (!content || content.length === 0) {
                console.error(`解析Excel文件失败: ${fileName} - 内容为空`);
                return this.getEmptyStats();
            }

            const workbook = XLSX.read(content, { type: 'array' });
            
            if (!workbook || !workbook.SheetNames || workbook.SheetNames.length === 0) {
                console.error(`解析Excel文件失败: ${fileName} - 无法读取工作簿内容`);
                return this.getEmptyStats();
            }
            
            // 优先查找包含测试数据的sheet
            const targetSheetNames = [
                '串口打印测试报告', '测试报告', 'Test Report', 
                '报告', 'Report', '测试结果'
            ];
            
            let targetSheet = null;
            let targetSheetName = '';
            
            for (const name of targetSheetNames) {
                const foundSheet = workbook.SheetNames.find(sheetName => 
                    sheetName.includes(name)
                );
                if (foundSheet) {
                    targetSheet = workbook.Sheets[foundSheet];
                    targetSheetName = foundSheet;
                    break;
                }
            }
            
            // 如果没有找到目标sheet，尝试第3个sheet（根据您的文件结构）
            if (!targetSheet && workbook.SheetNames.length >= 3) {
                targetSheet = workbook.Sheets[workbook.SheetNames[2]];
                targetSheetName = workbook.SheetNames[2];
            }
            
            // 如果还没有找到，使用第一个非封面sheet
            if (!targetSheet) {
                const nonCoverSheets = workbook.SheetNames.filter(name => 
                    !name.includes('封面') && !name.includes('Sheet1')
                );
                if (nonCoverSheets.length > 0) {
                    targetSheet = workbook.Sheets[nonCoverSheets[0]];
                    targetSheetName = nonCoverSheets[0];
                } else {
                    targetSheet = workbook.Sheets[workbook.SheetNames[0]];
                    targetSheetName = workbook.SheetNames[0];
                }
            }

            if (!targetSheet) {
                console.warn(`未找到有效的测试报告sheet: ${fileName}`);
                return this.getEmptyStats();
            }

            console.log(`正在解析sheet: ${targetSheetName} (文件: ${fileName})`);
            
            // 将sheet转换为二维数组
            const rawData = XLSX.utils.sheet_to_json(targetSheet, { header: 1 });
            
            if (!rawData || rawData.length < 10) {
                console.warn(`数据行数不足 (文件: ${fileName})`);
                return this.getEmptyStats();
            }
            
            // 分析数据结构
            const analysis = this.analyzeExcelStructure(rawData);
            
            if (analysis.hasSummary) {
                // 从汇总行提取数据
                return this.parseFromSummary(analysis, rawData);
            } else {
                // 从详细测试用例统计
                return this.parseFromTestCases(analysis, rawData);
            }
            
        } catch (error) {
            console.error(`解析Excel文件失败: ${fileName} - ${error.message}`);
            console.error(error.stack);
            return this.getEmptyStats();
        }
    }

    // 分析Excel数据结构
    analyzeExcelStructure(data) {
        try {
            if (!data || !Array.isArray(data)) {
                console.error('分析Excel结构失败: 无效的数据格式');
                return {
                    hasSummary: false,
                    summaryRow: -1,
                    testCaseStartRow: -1,
                    statusColumn: -1,
                    titleColumn: -1,
                    columns: [],
                    reportDate: null
                };
            }
            
            const result = {
                hasSummary: false,
                summaryRow: -1,
                testCaseStartRow: -1,
                statusColumn: -1,
                titleColumn: -1,
                columns: []
            };
            
            // 查找测试状态列
            for (let row = 0; row < Math.min(10, data.length); row++) {
                if (Array.isArray(data[row])) {
                    for (let col = 0; col < data[row].length; col++) {
                        const cell = data[row][col];
                        if (cell && typeof cell === 'string') {
                            // 查找包含"测试状态"或"状态"的列
                            if (cell.includes('测试状态') || cell.includes('状态')) {
                                result.statusColumn = col;
                                result.testCaseStartRow = row + 1; // 下一行开始是数据
                            }
                            
                            // 查找标题行（包含"用例编号"）
                            if (cell.includes('用例编号') || cell.includes('用例标题')) {
                                result.testCaseStartRow = row + 1;
                                result.titleColumn = col;
                            }
                            
                            // 查找汇总信息（包含"通过率"、"失败率"等）
                            if (cell.includes('通过率') || cell.includes('失败率')) {
                                result.hasSummary = true;
                                result.summaryRow = row;
                            }
                        }
                    }
                }
            }
            
            // 如果没找到测试状态列，尝试其他常见列名
            if (result.statusColumn === -1) {
                for (let row = 0; row < Math.min(10, data.length); row++) {
                    if (Array.isArray(data[row])) {
                        for (let col = 0; col < data[row].length; col++) {
                            const cell = data[row][col];
                            if (cell && typeof cell === 'string') {
                                const lowerCell = cell.toLowerCase();
                                if (lowerCell.includes('result') || 
                                    lowerCell.includes('test') ||
                                    lowerCell.includes('执行结果')) {
                                    result.statusColumn = col;
                                    result.testCaseStartRow = row + 1;
                                    break;
                                }
                            }
                        }
                    }
                    if (result.statusColumn !== -1) break;
                }
            }
            
            // 提取测试日期
            result.reportDate = this.extractReportDate(data);
            
            return result;
        } catch (error) {
            console.error('分析Excel结构失败:', error.message);
            console.error(error.stack);
            return {
                hasSummary: false,
                summaryRow: -1,
                testCaseStartRow: -1,
                statusColumn: -1,
                titleColumn: -1,
                columns: [],
                reportDate: null
            };
        }
    }

    // 从数据中提取测试日期
    extractReportDate(data) {
        try {
            if (!data || !Array.isArray(data)) {
                return null;
            }
            
            for (let row = 0; row < Math.min(5, data.length); row++) {
                if (Array.isArray(data[row])) {
                    for (let col = 0; col < data[row].length; col++) {
                        const cell = data[row][col];
                        if (cell && typeof cell === 'string') {
                            // 查找"测试日期："模式
                            if (cell.includes('测试日期：') || cell.includes('测试日期:')) {
                                // 查找同一行后面的日期值
                                for (let nextCol = col + 1; nextCol < data[row].length; nextCol++) {
                                    const dateCell = data[row][nextCol];
                                    if (dateCell && typeof dateCell === 'string') {
                                        // 验证日期格式
                                        if (dateCell.match(/\d{4}[.\/-]\d{1,2}[.\/-]\d{1,2}/)) {
                                            return dateCell;
                                        }
                                    }
                                }
                            }
                            
                            // 直接匹配日期格式
                            if (cell.match(/\d{4}[.\/-]\d{1,2}[.\/-]\d{1,2}/)) {
                                return cell;
                            }
                        }
                    }
                }
            }
            return null;
        } catch (error) {
            console.error('提取测试日期失败:', error.message);
            return null;
        }
    }

    // 从汇总信息解析
    parseFromSummary(analysis, data) {
        try {
            if (!data || !Array.isArray(data) || analysis.summaryRow === -1) {
                console.error('从汇总信息解析失败: 无效的分析结果或数据');
                return this.getEmptyStats();
            }
            
            let passedRate = 0;
            let failedRate = 0;
            let blockedRate = 0;
            let totalCount = 0;
            
            const summaryRow = analysis.summaryRow;
            
            // 查找汇总数据
            for (let row = Math.max(0, summaryRow - 2); row <= Math.min(summaryRow + 2, data.length - 1); row++) {
                if (Array.isArray(data[row])) {
                    for (let col = 0; col < data[row].length; col++) {
                        const cell = data[row][col];
                        if (cell && typeof cell === 'string') {
                            const lowerCell = cell.toLowerCase();
                            
                            // 查找总用例数
                            if (lowerCell.includes('用例数量') || lowerCell.includes('测试用例数量')) {
                                for (let nextCol = col + 1; nextCol < Math.min(col + 5, data[row].length); nextCol++) {
                                    const value = data[row][nextCol];
                                    if (typeof value === 'number') {
                                        totalCount = value;
                                        break;
                                    } else if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
                                        totalCount = parseInt(value.trim());
                                        break;
                                    }
                                }
                            }
                            
                            // 查找通过率
                            if (lowerCell.includes('通过率')) {
                                for (let nextCol = col + 1; nextCol < Math.min(col + 5, data[row].length); nextCol++) {
                                    const value = data[row][nextCol];
                                    if (typeof value === 'number') {
                                        passedRate = value;
                                        break;
                                    } else if (typeof value === 'string') {
                                        const num = parseFloat(value);
                                        if (!isNaN(num)) {
                                            passedRate = num;
                                            break;
                                        }
                                    }
                                }
                            }
                            
                            // 查找失败率
                            if (lowerCell.includes('失败率')) {
                                for (let nextCol = col + 1; nextCol < Math.min(col + 5, data[row].length); nextCol++) {
                                    const value = data[row][nextCol];
                                    if (typeof value === 'number') {
                                        failedRate = value;
                                        break;
                                    } else if (typeof value === 'string') {
                                        const num = parseFloat(value);
                                        if (!isNaN(num)) {
                                            failedRate = num;
                                            break;
                                        }
                                    }
                                }
                            }
                            
                            // 查找阻塞率
                            if (lowerCell.includes('阻塞率')) {
                                for (let nextCol = col + 1; nextCol < Math.min(col + 5, data[row].length); nextCol++) {
                                    const value = data[row][nextCol];
                                    if (typeof value === 'number') {
                                        blockedRate = value;
                                        break;
                                    } else if (typeof value === 'string') {
                                        const num = parseFloat(value);
                                        if (!isNaN(num)) {
                                            blockedRate = num;
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            
            // 如果没有找到总用例数，尝试从测试用例统计
            if (totalCount === 0 && analysis.testCaseStartRow !== -1 && analysis.statusColumn !== -1) {
                return this.parseFromTestCases(analysis, data);
            }
            
            // 计算各种状态的数量
            let passedCount = 0;
            let failedCount = 0;
            let blockedCount = 0;
            
            if (totalCount > 0) {
                if (passedRate > 0) passedCount = Math.round(totalCount * passedRate);
                if (failedRate > 0) failedCount = Math.round(totalCount * failedRate);
                if (blockedRate > 0) blockedCount = Math.round(totalCount * blockedRate);
                
                // 确保总数一致
                const sum = passedCount + failedCount + blockedCount;
                if (sum > totalCount) {
                    // 按比例调整
                    const scale = totalCount / sum;
                    passedCount = Math.round(passedCount * scale);
                    failedCount = Math.round(failedCount * scale);
                    blockedCount = totalCount - passedCount - failedCount;
                } else if (sum < totalCount) {
                    // 剩余的作为通过
                    passedCount += totalCount - sum;
                }
            }
            
            return {
                totalCount,
                passedCount,
                failedCount,
                blockedCount,
                skippedCount: 0,
                reportDate: analysis.reportDate
            };
        } catch (error) {
            console.error('从汇总信息解析失败:', error.message);
            console.error(error.stack);
            return this.getEmptyStats();
        }
    }

    // 从测试用例详细数据解析
    parseFromTestCases(analysis, data) {
        try {
            if (!data || !Array.isArray(data)) {
                console.error('从测试用例详细数据解析失败: 无效的数据格式');
                return this.getEmptyStats();
            }
            
            if (!analysis || typeof analysis !== 'object') {
                console.error('从测试用例详细数据解析失败: 无效的分析结果');
                return this.getEmptyStats();
            }
            
            let totalCount = 0;
            let passedCount = 0;
            let failedCount = 0;
            let blockedCount = 0;
            let skippedCount = 0;
            
            if (analysis.testCaseStartRow === -1 || analysis.statusColumn === -1) {
                // 如果没有找到状态列，尝试查找所有可能的状态列
                for (let row = 0; row < Math.min(50, data.length); row++) {
                    if (Array.isArray(data[row])) {
                        // 从可能的第8行开始查找数据（根据您的文件结构）
                        const startRow = row > 7 ? row : 8;
                        
                        for (let dataRow = startRow; dataRow < Math.min(startRow + 100, data.length); dataRow++) {
                            if (!Array.isArray(data[dataRow])) continue;
                            
                            // 尝试每个列作为状态列
                            for (let col = 0; col < Math.min(15, data[dataRow].length); col++) {
                                const cell = data[dataRow][col];
                                if (cell && typeof cell === 'string') {
                                    const status = cell.trim();
                                    
                                    if (status === '通过' || status === 'Pass' || status === 'PASS') {
                                        totalCount++;
                                        passedCount++;
                                    } else if (status === '失败' || status === 'Fail' || status === 'FAIL') {
                                        totalCount++;
                                        failedCount++;
                                    } else if (status === '阻塞' || status === 'Blocked' || status === 'BLOCKED') {
                                        totalCount++;
                                        blockedCount++;
                                    } else if (status === '跳过' || status === 'Skip' || status === 'SKIP') {
                                        totalCount++;
                                        skippedCount++;
                                    }
                                }
                            }
                        }
                        
                        if (totalCount > 0) break;
                    }
                }
            } else {
                // 使用找到的状态列进行统计
                for (let row = analysis.testCaseStartRow; row < Math.min(analysis.testCaseStartRow + 200, data.length); row++) {
                    if (!Array.isArray(data[row])) continue;
                    
                    if (analysis.statusColumn < data[row].length) {
                        const statusCell = data[row][analysis.statusColumn];
                        if (statusCell && typeof statusCell === 'string') {
                            const status = statusCell.trim();
                            
                            if (status === '通过' || status === 'Pass' || status === 'PASS') {
                                totalCount++;
                                passedCount++;
                            } else if (status === '失败' || status === 'Fail' || status === 'FAIL') {
                                totalCount++;
                                failedCount++;
                            } else if (status === '阻塞' || status === 'Blocked' || status === 'BLOCKED') {
                                totalCount++;
                                blockedCount++;
                            } else if (status === '跳过' || status === 'Skip' || status === 'SKIP') {
                                totalCount++;
                                skippedCount++;
                            } else if (status && status.length > 0 && status.length < 20) {
                                // 可能还有其他状态值
                                totalCount++;
                            }
                        }
                    }
                }
            }
            
            return {
                totalCount,
                passedCount,
                failedCount,
                blockedCount,
                skippedCount,
                reportDate: analysis.reportDate
            };
        } catch (error) {
            console.error('从测试用例详细数据解析失败:', error.message);
            console.error(error.stack);
            return this.getEmptyStats();
        }
    }

    getEmptyStats() {
        return {
            totalCount: 0,
            passedCount: 0,
            failedCount: 0,
            blockedCount: 0,
            skippedCount: 0,
            reportDate: null
        };
    }

    renderTable(stats) {
        const tableBody = document.querySelector('#bug-stats-table tbody');
        if (!tableBody) return;

        tableBody.innerHTML = '';

        // 按bug数量排序
        stats.sort((a, b) => b.bugs - a.bugs);

        stats.forEach(stat => {
            const row = document.createElement('tr');
            row.dataset.module = stat.module.toLowerCase();
            row.dataset.version = stat.version.toLowerCase();
            row.dataset.bugs = stat.bugs;
            row.dataset.total = stat.total;
            
            // 设置行的bug级别样式
            const bugLevel = this.getBugLevel(stat.bugs);
            row.className = `${bugLevel}-bug`;
            
            const passRate = stat.total > 0 ? ((stat.passed / stat.total) * 100).toFixed(1) : 0;
            row.dataset.passRate = passRate;
            
            // 根据通过率设置进度条颜色
            let progressLevel = 'high';
            if (passRate < 60) {
                progressLevel = 'low';
            } else if (passRate < 85) {
                progressLevel = 'medium';
            }
            
            row.innerHTML = `
                <td>${stat.module}</td>
                <td>${stat.version}</td>
                <td class="bug-count ${bugLevel}">
                    <span class="status-indicator ${bugLevel}"></span>
                    ${stat.bugs}
                </td>
                <td>${stat.total}</td>
                <td>
                    <div class="progress-container">
                        <div class="progress-bar ${progressLevel}" style="width: ${passRate}%"></div>
                        <span class="progress-text">${passRate}%</span>
                    </div>
                </td>
            `;
            
            tableBody.appendChild(row);
        });
        
        // 添加CSS样式
        this.addProgressBarStyles();
    }
    
    filterTable(searchTerm) {
        const rows = document.querySelectorAll('#bug-stats-table tbody tr');
        const searchLower = searchTerm.toLowerCase().trim();
        
        rows.forEach(row => {
            const module = row.dataset.module;
            const version = row.dataset.version;
            
            if (module.includes(searchLower) || version.includes(searchLower)) {
                row.style.display = '';
            } else {
                row.style.display = 'none';
            }
        });
    }
    
    sortTable(field) {
        const table = document.getElementById('bug-stats-table');
        const tbody = table.querySelector('tbody');
        const rows = Array.from(tbody.querySelectorAll('tr'));
        
        // 获取当前排序方向
        const currentSort = table.getAttribute('data-sort');
        const currentDirection = table.getAttribute('data-sort-direction') || 'asc';
        
        // 确定新的排序方向
        let direction = 'asc';
        if (currentSort === field && currentDirection === 'asc') {
            direction = 'desc';
        }
        
        // 更新表格排序属性
        table.setAttribute('data-sort', field);
        table.setAttribute('data-sort-direction', direction);
        
        // 排序行
        rows.sort((a, b) => {
            let aValue = a.dataset[field];
            let bValue = b.dataset[field];
            
            // 转换为数字进行比较
            if (!isNaN(parseFloat(aValue)) && !isNaN(parseFloat(bValue))) {
                aValue = parseFloat(aValue);
                bValue = parseFloat(bValue);
            }
            
            // 比较值
            let comparison = 0;
            if (aValue > bValue) {
                comparison = 1;
            } else if (aValue < bValue) {
                comparison = -1;
            }
            
            // 根据方向调整排序
            return direction === 'desc' ? comparison * -1 : comparison;
        });
        
        // 重新添加行到表格
        rows.forEach(row => tbody.appendChild(row));
        
        // 更新表头排序指示器
        this.updateSortIndicators();
    }
    
    updateSortIndicators() {
        const table = document.getElementById('bug-stats-table');
        const currentSort = table.getAttribute('data-sort');
        const currentDirection = table.getAttribute('data-sort-direction');
        
        // 移除所有排序指示器
        const headers = document.querySelectorAll('#bug-stats-table th[data-sort]');
        headers.forEach(header => {
            header.classList.remove('sort-asc', 'sort-desc');
            header.textContent = header.textContent.replace(/[↑↓]/g, '');
        });
        
        // 添加当前排序指示器
        if (currentSort) {
            const currentHeader = document.querySelector(`#bug-stats-table th[data-sort="${currentSort}"]`);
            if (currentHeader) {
                currentHeader.classList.add(`sort-${currentDirection}`);
            }
        }
    }

    addProgressBarStyles() {
        if (!document.getElementById('progress-styles')) {
            const style = document.createElement('style');
            style.id = 'progress-styles';
            style.textContent = `
                .progress-container {
                    width: 100px;
                    height: 20px;
                    background-color: #e0e0e0;
                    border-radius: 10px;
                    position: relative;
                    overflow: hidden;
                }
                .progress-bar {
                    height: 100%;
                    background-color: #4CAF50;
                    border-radius: 10px;
                    transition: width 0.3s ease;
                }
                .progress-bar.low {
                    background-color: #f44336;
                }
                .progress-bar.medium {
                    background-color: #ff9800;
                }
                .progress-bar.high {
                    background-color: #4CAF50;
                }
                .progress-text {
                    position: absolute;
                    top: 0;
                    left: 0;
                    width: 100%;
                    height: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 11px;
                    color: #333;
                    font-weight: bold;
                }
                
                /* 表格行样式 */
                #bug-stats-table tr.red-bug {
                    background-color: rgba(244, 67, 54, 0.1);
                    border-left: 4px solid #f44336;
                }
                #bug-stats-table tr.none-bug {
                    /* 无特殊样式，保持默认 */
                }
                
                /* Bug计数样式 */
                .bug-count.red {
                    color: #f44336;
                    font-weight: bold;
                }
                .bug-count.none {
                    color: #388e3c;
                    font-weight: bold;
                }
                
                /* 状态指示器 */
                .status-indicator {
                    display: inline-block;
                    width: 8px;
                    height: 8px;
                    border-radius: 50%;
                    margin-right: 4px;
                    vertical-align: middle;
                }
                .status-indicator.red {
                    background-color: #f44336;
                }
                .status-indicator.none {
                    background-color: #388e3c;
                }
            `;
            document.head.appendChild(style);
        }
    }

    getBugLevel(bugCount) {
        if (bugCount > 0) return 'red';
        return 'none';
    }

    updateStatsSummary(stats) {
        const totalModules = stats.length;
        
        let totalBugs = 0;
        let modulesWithBugs = 0;
        let totalTests = 0;
        let totalPassed = 0;
        
        stats.forEach(stat => {
            totalBugs += stat.bugs;
            totalTests += stat.total;
            totalPassed += stat.passed;
            
            // 统计有待解决Bug的模块数
            if (stat.bugs > 0) {
                modulesWithBugs++;
            }
        });
        
        const overallPassRate = totalTests > 0 ? ((totalPassed / totalTests) * 100).toFixed(1) : 0;
        
        document.getElementById('total-modules').textContent = totalModules;
        document.getElementById('critical-modules').textContent = totalBugs;
        document.getElementById('medium-modules').textContent = modulesWithBugs;
        document.getElementById('low-modules').textContent = `${overallPassRate}%`;
        
        // 更新卡片标题
        this.updateCardTitles();
    }

    updateCardTitles() {
        const cards = document.querySelectorAll('.summary-card');
        if (cards[0]) cards[0].querySelector('h3').textContent = '总模块数';
        if (cards[1]) cards[1].querySelector('h3').textContent = '总Bug数';
        if (cards[2]) cards[2].querySelector('h3').textContent = '待解决Bug的模块数';
        if (cards[3]) cards[3].querySelector('h3').textContent = '总通过率';
    }

    updateLastUpdateTime() {
        this.lastUpdate = new Date();
        const timeElement = document.getElementById('last-update-time');
        if (timeElement) {
            timeElement.textContent = this.lastUpdate.toLocaleString();
        }
    }

    showLoading(show) {
        const refreshBtn = document.getElementById('refresh-btn');
        if (refreshBtn) {
            refreshBtn.disabled = show;
            refreshBtn.textContent = show ? '加载中...' : '手动刷新';
            
            const loadingSpan = refreshBtn.querySelector('.loading');
            if (loadingSpan) {
                loadingSpan.style.display = show ? 'inline-block' : 'none';
            }
        }
    }

    showMessage(type, message, duration = 3000) {
        console.log(`${type}: ${message}`);
        
        // 移除旧消息
        const oldMessages = document.querySelectorAll('.message');
        oldMessages.forEach(msg => msg.remove());
        
        // 创建新消息
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${type}`;
        messageDiv.style.cssText = `
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%);
            padding: 12px 24px;
            background-color: ${type === 'success' ? '#4CAF50' : 
                             type === 'error' ? '#f44336' : 
                             type === 'warning' ? '#ff9800' : '#2196F3'};
            color: white;
            border-radius: 6px;
            z-index: 1000;
            font-size: 14px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            animation: slideIn 0.3s ease;
            max-width: 80%;
            text-align: center;
        `;
        // 将换行符转换为<br>标签以正确显示多行消息
        messageDiv.innerHTML = message.replace(/\n/g, '<br>');
        document.body.appendChild(messageDiv);
        
        // 添加动画样式
        if (!document.getElementById('message-animation')) {
            const style = document.createElement('style');
            style.id = 'message-animation';
            style.textContent = `
                @keyframes slideIn {
                    from { transform: translateX(-50%) translateY(-20px); opacity: 0; }
                    to { transform: translateX(-50%) translateY(0); opacity: 1; }
                }
                @keyframes slideOut {
                    from { transform: translateX(-50%) translateY(0); opacity: 1; }
                    to { transform: translateX(-50%) translateY(-20px); opacity: 0; }
                }
            `;
            document.head.appendChild(style);
        }
        
        setTimeout(() => {
            messageDiv.style.animation = 'slideOut 0.3s ease';
            setTimeout(() => {
                if (messageDiv.parentNode) {
                    messageDiv.parentNode.removeChild(messageDiv);
                }
            }, 300);
        }, duration);
    }

    enableFallbackMode() {
        console.log('启用降级模式');
        
        // 使用模拟数据
        const mockData = [
            { 
                module: '打印模块', 
                version: 'v1.0.0', 
                bugs: 2, 
                total: 26,
                passed: 24,
                blocked: 0,
                skipped: 2,
                timestamp: new Date().toLocaleString(),
                reportDate: '2025.11.14'
            },
            { 
                module: '打印模块功能测试', 
                version: 'v1.0.0', 
                bugs: 3, 
                total: 59,
                passed: 49,
                blocked: 7,
                skipped: 0,
                timestamp: new Date().toLocaleString(),
                reportDate: '2025.11.12'
            }
        ];
        
        this.renderTable(mockData);
        this.updateStatsSummary(mockData);
        this.showMessage('warning', '⚠️ 已启用降级模式，显示模拟数据');
    }

    showEmptyState() {
        const tableBody = document.querySelector('#bug-stats-table tbody');
        if (!tableBody) return;

        tableBody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align: center; padding: 60px; color: #666;">
                    <div style="font-size: 48px; margin-bottom: 20px; opacity: 0.5;">📊</div>
                    <h3 style="margin-bottom: 10px;">没有找到测试报告数据</h3>
                    <p>请检查Gitee仓库配置或网络连接</p>
                </td>
            </tr>
        `;
        
        this.updateStatsSummary([]);
    }

    startAutoUpdate() {
        this.stopAutoUpdate();
        
        const interval = CONFIG.APP.REFRESH_INTERVAL;
        this.updateTimer = setInterval(() => {
            this.loadData(true);
        }, interval);
        
        // 更新按钮状态
        const startBtn = document.getElementById('start-auto-update-btn');
        const stopBtn = document.getElementById('stop-auto-update-btn');
        if (startBtn) startBtn.disabled = true;
        if (stopBtn) stopBtn.disabled = false;
        
        // 更新状态显示
        const statusElement = document.getElementById('auto-update-status');
        if (statusElement) {
            statusElement.className = 'auto-update-status active';
            statusElement.textContent = `自动更新: 运行中 (${interval / 1000}秒间隔)`;
        }
        
        console.log(`自动更新已启动，间隔: ${interval / 1000}秒`);
        this.showMessage('info', `🔄 自动更新已启动，间隔: ${interval / 1000}秒`, 2000);
    }

    stopAutoUpdate() {
        if (this.updateTimer) {
            clearInterval(this.updateTimer);
            this.updateTimer = null;
            
            // 更新按钮状态
            const startBtn = document.getElementById('start-auto-update-btn');
            const stopBtn = document.getElementById('stop-auto-update-btn');
            if (startBtn) startBtn.disabled = false;
            if (stopBtn) stopBtn.disabled = true;
            
            // 更新状态显示
            const statusElement = document.getElementById('auto-update-status');
            if (statusElement) {
                statusElement.className = 'auto-update-status inactive';
                statusElement.textContent = '自动更新: 未启动';
            }
            
            console.log('自动更新已停止');
            this.showMessage('info', '⏸️ 自动更新已停止', 2000);
        }
    }
}

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    const script = document.createElement('script');
    script.src = '/config.js';
    script.onload = () => {
        window.bugStatsSystem = new BugStatsSystem();
    };
    script.onerror = () => {
        console.error('无法加载配置文件');
        // 即使配置加载失败，也尝试初始化系统
        window.bugStatsSystem = new BugStatsSystem();
    };
    document.head.appendChild(script);
});