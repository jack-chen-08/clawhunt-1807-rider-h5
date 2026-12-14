# 两段构建：第一段装依赖并产出静态文件，第二段只带 runtime 需要的东西
# 上下文是项目根（不是 h5/），因为页面要引用 ../shared 里的跨端共用逻辑
FROM node:20-alpine AS build
WORKDIR /app
COPY h5/package.json h5/package-lock.json ./
RUN npm ci
COPY shared /shared
COPY h5/ ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/package.json ./
COPY h5/vite.config.ts ./
EXPOSE 4173
CMD ["npx", "vite", "preview", "--host", "0.0.0.0", "--port", "4173"]
