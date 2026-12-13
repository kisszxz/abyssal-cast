# 《沧澜垂钓》Netlify 发布指南

本项目采用零构建依赖的纯静态 ES Modules 架构，直接从 GitHub 导入 Netlify 即可免费上线并支持手机/电脑访问。

## 一、三步发布到 Netlify

1. **推送到 GitHub**
   ```bash
   cd /Users/I061044/Documents/max/Development/abyssal-cast
   git init
   git add .
   git commit -m "Initial release: Abyssal Cast"
   # 在 GitHub 新建空仓库后关联并推送：
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```

2. **在 Netlify 导入仓库**
   - 登录 [app.netlify.com](https://app.netlify.com/) → 点击 **Add new site** → **Import an existing project** → 选择 **GitHub** 并选中你的仓库。
   - 构建配置：
     - **Build command**：留空（不需要编译）
     - **Publish directory**：`.`（如果 `index.html` 在仓库根目录）
   - 点击 **Deploy site**，约 10～20 秒即生成可公开访问的 HTTPS 链接！

3. **调试模式说明（防普通玩家看到作弊面板）**
   - 公开访问 `https://你的站点.netlify.app/` 时，右上角 **⚙️ 调参/测试金按钮默认隐藏**。
   - 你自己想调手感或测试后期神兽水域时，访问 **`https://你的站点.netlify.app/?debug=1`** 即可打开调试按钮。

## 二、多人访问时的存档隔离说明

- 游戏存档使用浏览器的 `localStorage`，数据保存在**每位玩家自己的手机/电脑本地浏览器中**，天然 100% 隔离，互不影响，无需任何后端服务器。
- 玩家可通过游戏内 **💾 存档与备份** 按钮管理 3 个存档槽位，或导出/导入 `.json` 文件实现跨设备备份迁移。
