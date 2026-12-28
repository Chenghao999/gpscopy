# gpscopy TODO / Roadmap

> 与本地计划 `~/Documents/GitHub/TODO.md` 同步。

## v0.1.0（已完成）

- [x] CLI：`show` / `scan` / `apply`
- [x] 单供体（`--from`）与就近匹配（`--nearest` + `--max-diff`）
- [x] 原地写（`--backup` 生成 `.orig`）与复制模式（`--output` 保留目录结构）
- [x] 格式：Sony ARW / HIF、JPEG、iPhone HEIC / HEIF、常见其他 RAW、TIFF / PNG / WebP
- [x] 安全：`--dry-run`、已有 GPS 默认跳过、输出/备份冲突报错、写后重读校验
- [x] 修复：南纬/西经符号写入；不同照片时区解析不一致导致的时间差错误
- [x] vitest 测试（含真实 A7M5 ARW 写入校验）

## 待办

- [ ] Windows 实机测试（`npx -y pnpm@11.18.0 install` 后运行），补充测试样片
- [ ] 补充其他相机 RAW 样片验证（CR3 / NEF / RAF 等写入）
- [ ] 安装与使用说明补充 Windows 用法
- [ ] 元数据完善：读取时 EXIF GPS 缺失则回退 `XMP:GPSLatitude/GPSLongitude`；评估写入时是否同步写 XMP GPS
- [ ] 文档补充元数据说明（见下）
- [ ] （可选）单文件可执行打包（Node SEA / pkg），免装 Node
- [ ] （可选）以后需要图形界面时，把 CLI 内核包一层 Tauri

## 元数据说明（备忘）

| 元数据 | 是什么 | 与 GPS 的关系 | gpscopy 当前处理 |
|---|---|---|---|
| EXIF | 拍摄参数（时间、光圈、快门、机型、镜头等） | GPS 坐标放在 EXIF 的 GPS IFD 里，最常见来源 | 读 / 写 |
| TIFF / IFD | 底层目录结构（IFD = 标签目录）；JPEG 的 EXIF 是 TIFF 结构的一段；ARW / CR2 / NEF 等 RAW 本身就是 TIFF 格式 | GPS 坐标就是 TIFF GPS IFD（0x8825） | 由 ExifTool 处理 |
| MakerNotes | 相机厂商私有信息 | 不含 GPS，但读写 RAW 时须保留 | 由 ExifTool 保留 |
| XMP | Adobe XML 元数据（Lightroom 评分、关键词、修图记录；少数软件也写 GPS） | 少数工具只在 `XMP:GPSLatitude/GPSLongitude` 写 GPS，EXIF 里没有 | 暂未读取 / 未写入，待办 |
| IPTC | 老式新闻/图库元数据（说明、关键词、作者） | 一般不含 GPS | 无关 |
| ICC | 色彩配置文件 | 无关 | 无关 |
