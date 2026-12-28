// pm2 start deploy/ecosystem.config.js  (저장소 최상위 폴더에서 실행)
module.exports = {
  apps: [
    {
      name: 'lol-scrim-api',
      cwd: __dirname + '/../server',
      script: 'dist/main.js',
      instances: 1, // 정기 작업(게임 중 확인)이 겹치지 않게 1개만
      env: { NODE_ENV: 'production' },
      max_memory_restart: '400M',
    },
  ],
};
