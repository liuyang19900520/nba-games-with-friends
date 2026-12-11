const { defineConfig } = require('@tarojs/cli')
module.exports = defineConfig({
  projectName: 'nba-mvp',
  date: '2026-10-28',
  designWidth: 375,
  deviceRatio: { 375: 2, 640: 2.34 / 2, 750: 1, 828: 1.81 / 2 },
  sourceRoot: 'src',
  outputRoot: `dist/${process.env.TARO_ENV}`,
  framework: 'react',
  compiler: 'webpack5',
  cache: { enable: false },
  defineConstants: {
    'process.env.TARO_APP_SUPABASE_URL': JSON.stringify(process.env.TARO_APP_SUPABASE_URL || ''),
    'process.env.TARO_APP_SUPABASE_ANON_KEY': JSON.stringify(process.env.TARO_APP_SUPABASE_ANON_KEY || ''),
  },
  plugins: [],
  // H5: full static/. weapp: bundle only court.png (296KB) + 30 team logos (420KB) so main package stays < 2MB; player headshots load remotely.
  copy: {
    patterns: process.env.TARO_ENV === 'h5'
      ? [{ from: 'static/', to: 'dist/h5/' }]
      : process.env.TARO_ENV === 'weapp'
        ? [
            { from: 'static/img/court.png', to: 'dist/weapp/img/court.png' },
            { from: 'static/img/teams/', to: 'dist/weapp/img/teams/' },
          ]
        : [],
    options: {},
  },
  // TARO_APP_* env vars are injected automatically (see .env files)
  mini: {
    postcss: { pxtransform: { enable: true, config: {} }, cssModules: { enable: false } },
    optimizeMainPackage: { enable: true }
  },
  h5: {
    publicPath: '/',
    staticDirectory: 'static',
    router: { mode: 'hash' },
    output: {
      filename: 'js/[name].[contenthash:8].js',
      chunkFilename: 'chunk/[name].[contenthash:8].js',
    },
    miniCssExtractPluginOption: {
      ignoreOrder: true,
      filename: 'css/[name].[contenthash:8].css',
      chunkFilename: 'css/[name].[contenthash:8].css',
    },
    postcss: { autoprefixer: { enable: true }, cssModules: { enable: false } }
  }
})
