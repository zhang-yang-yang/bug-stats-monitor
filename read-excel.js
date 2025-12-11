const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

/**
 * 读取Excel文件中每个模块的版本信息（第4行F列）
 * @param {string} filePath - Excel文件路径
 * @returns {Object} - 模块名称到版本的映射
 */
function readModuleVersionsFromExcel(filePath) {
    try {
        // 读取Excel文件
        const workbook = XLSX.readFile(filePath);
        
        // 获取所有工作表名称
        const sheetNames = workbook.SheetNames;
        
        // 存储模块版本映射
        const moduleVersions = {};
        
        // 遍历每个工作表
        sheetNames.forEach(sheetName => {
            // 获取工作表
            const worksheet = workbook.Sheets[sheetName];
            
            // 解析第4行F列的数据（Excel行号从1开始，列号F是第6列）
            const cellAddress = XLSX.utils.encode_cell({ r: 3, c: 5 }); // r: 行索引（从0开始）, c: 列索引（从0开始）
            const cell = worksheet[cellAddress];
            
            // 如果单元格存在数据
            if (cell && cell.v) {
                // 使用文件名作为模块名称
                const moduleName = path.basename(filePath, path.extname(filePath));
                moduleVersions[moduleName] = cell.v.toString().trim();
                console.log(`模块: ${moduleName}, 版本: ${moduleVersions[moduleName]}`);
            }
        });
        
        return moduleVersions;
    } catch (error) {
        console.error('读取Excel文件失败:', error.message);
        console.error(error.stack);
        return {};
    }
}

/**
 * 将模块版本信息写入到JSON文件
 * @param {Object} moduleVersions - 模块版本映射
 * @param {string} outputPath - 输出JSON文件路径
 */
function writeModuleVersionsToJson(moduleVersions, outputPath) {
    try {
        fs.writeFileSync(outputPath, JSON.stringify(moduleVersions, null, 2), 'utf8');
        console.log(`模块版本信息已写入: ${outputPath}`);
    } catch (error) {
        console.error('写入JSON文件失败:', error.message);
        console.error(error.stack);
    }
}

// 如果直接运行此文件
if (require.main === module) {
    const excelFilePath = path.join(__dirname, '数据库模块测试报告.xlsx');
    const jsonOutputPath = path.join(__dirname, 'module-versions.json');
    
    // 读取模块版本信息
    const moduleVersions = readModuleVersionsFromExcel(excelFilePath);
    
    // 写入JSON文件
    writeModuleVersionsToJson(moduleVersions, jsonOutputPath);
}

module.exports = { readModuleVersionsFromExcel, writeModuleVersionsToJson };