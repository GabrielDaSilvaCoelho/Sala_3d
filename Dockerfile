FROM node:22-alpine
WORKDIR /app
COPY --chown=node:node backend backend
COPY --chown=node:node frontend frontend
USER node
ENV HOST=0.0.0.0 PORT=8092
EXPOSE 8092
CMD ["node","backend/start.cjs"]
