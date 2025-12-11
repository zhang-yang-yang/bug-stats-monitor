const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');
const WebSocket = require('ws');

const PORT = process.env.PORT || 8083;

const server = http.createServer((req, res) => {
    // 处理CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    
    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }
    
    // 处理代理请求
    if (req.url.startsWith('/api/gitee')) {
        const targetUrl = `https://gitee.com${req.url.replace('/api/gitee', '')}`;
        console.log(`转发请求到: ${targetUrl}`);
        
        // 复制请求头并添加完整的浏览器请求头信息以避免403错误
        const headers = { ...req.headers };
        // 使用最新的Chrome User-Agent以避免被识别为机器人
        headers['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
        headers['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.9';
        headers['Accept-Language'] = 'zh-CN,zh;q=0.9,en;q=0.8';
        headers['Accept-Encoding'] = 'gzip, deflate, br';
        headers['Connection'] = 'keep-alive';
        headers['Upgrade-Insecure-Requests'] = '1';
        headers['Referer'] = 'https://gitee.com/';
        
        // 添加Gitee API令牌
        headers['Authorization'] = 'token 0a16ededcb2c53529d4a123fa2ad1647';
        console.log('已添加API令牌到请求头');
      // 转发请求到Gitee API，暂时禁用SSL证书验证以解决证书错误
        const proxyReq = https.request(targetUrl, { method: req.method, headers, rejectUnauthorized: false }, (proxyRes) => {
            res.writeHead(proxyRes.statusCode, proxyRes.headers);
            proxyRes.pipe(res);
        });
        
        proxyReq.on('error', (e) => {
            console.error('代理请求错误:', e);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: '代理请求失败' }));
        });
        
        req.pipe(proxyReq);
        return;
    }
    
    // 提供静态文件
    const filePath = req.url === '/' ? path.join('public', 'index.html') : path.join('public', req.url.substring(1));
    const extname = path.extname(filePath);
    const contentType = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json'
    }[extname] || 'text/plain';
    
    fs.readFile(filePath, (err, content) => {
        if (err) {
            if (err.code === 'ENOENT') {
                res.writeHead(404);
                res.end('File not found');
            } else {
                res.writeHead(500);
                res.end('Server error');
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content, 'utf-8');
        }
    });
});
// 启动服务器
server.listen(PORT, () => {
    console.log(`服务器运行在 http://localhost:${PORT}`);
});

// 创建WebSocket服务器
const wss = new WebSocket.Server({ server });

// 存储所有连接的客户端
const clients = new Set();

// WebSocket连接处理
wss.on('connection', (ws) => {
    console.log('新的WebSocket连接');
    
    // 添加客户端到集合
    clients.add(ws);
    
    // 发送初始连接消息
    ws.send(JSON.stringify({
        type: 'connected',
        message: '已连接到实时数据服务器'
    }));
    
    // 处理客户端消息
    ws.on('message', (message) => {
        console.log('收到客户端消息:', message);
    });
    
    // 处理连接关闭
    ws.on('close', () => {
        console.log('WebSocket连接关闭');
        clients.delete(ws);
    });
    
    // 处理错误
    ws.on('error', (error) => {
        console.error('WebSocket错误:', error);
        clients.delete(ws);
    });
});

// 导出广播函数，用于向所有客户端发送消息
module.exports.broadcast = (data) => {
    const message = JSON.stringify(data);
    clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    });
};