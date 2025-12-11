const https = require('https');

module.exports = (req, res) => {
  // 处理CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }
  
  // 从请求URL中提取Gitee API路径
  const giteePath = req.url.replace('/api/gitee', '');
  const targetUrl = `https://gitee.com${giteePath}`;
  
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
  
  // 添加Gitee API令牌（从环境变量获取）
  if (process.env.GITEE_API_TOKEN) {
    headers['Authorization'] = `token ${process.env.GITEE_API_TOKEN}`;
  }
  
  // 转发请求到Gitee API
  const proxyReq = https.request(targetUrl, { 
    method: req.method, 
    headers, 
    rejectUnauthorized: false 
  }, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });
  
  proxyReq.on('error', (e) => {
    console.error('代理请求错误:', e);
    res.status(500).json({ error: '代理请求失败' });
  });
  
  req.pipe(proxyReq);
};
