# 剑三接打日程（V2）自托管镜像
# 单端口：Node.js 内置 SQLite + 托管前端 dist/，无需外部数据库服务
FROM node:22-bookworm-slim

WORKDIR /app

# 先复制依赖清单以利用 Docker 层缓存
COPY package.json package-lock.json ./
RUN npm ci

# 复制其余源码并构建前端静态资源
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_PATH=/app/data/j3-scheduler.sqlite

# SQLite 数据目录（docker-compose 中挂载命名卷）
VOLUME ["/app/data"]
EXPOSE 3000

# 启动时自动执行幂等迁移（建表 / 默认管理员 / V1 数据导入 / 名册映射），再监听端口
CMD ["node", "server.mjs"]
