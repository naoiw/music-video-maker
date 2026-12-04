# FFmpeg / FFprobe

利用者が同一ビルドの FFmpeg と FFprobe を別途インストールする。setup.bat は不足時に WinGet の Gyan.FFmpeg を導入する。手動導入は [環境構築とビルド](setup.md) を参照。

必要な機能は libx264、AAC、MP3、PNG/JPEG/GIF、afftdn 等の音声フィルタ。結合テストには libmp3lame と lavfi も必要。画面下部の「実行環境」で検出情報を確認できる。実行ファイルと同じディレクトリに利用者が手動配置した場合はそれを優先し、それ以外は PATH から探す。

FFmpeg は外部プロセスとして起動し、アプリからリンクしない。リポジトリ・Releases・CI Artifact では FFmpeg を再配布しない。各ソフトウェアのライセンスを区別する。FFmpeg の詳細は https://ffmpeg.org/legal.html を参照。

macOSはHomebrewのffmpeg-full、Ubuntuはaptのffmpegを基本とする。setup.shの機能検査で必要なエンコーダ・フィルタを確認し、run.shからシェルのPATHを引き継いで起動する。CIのmacOS/Linuxは各OSのパッケージを用いるためWindowsの固定ビルドとはバージョンが異なる場合がある。

#40 のGPUエンコードはオプション。FFmpegが h264_nvenc / h264_qsv / h264_amf / h264_videotoolbox を備えていても、実際の利用には対応するGPU/ドライバが必要。ソースのみの公開方針は維持し、GPU SDKや追加のバイナリを同梱しない。CPU libx264 は引き続き必須。

#36で showfreqs / showwaves / showvolume / showspectrum / drawgrid / colorkey / apad / tpad と FFV1 エンコーダーを利用する。有限長の無音一時MKVに可視化してから通常のMP4合成に渡す。libx264、AACと既存GPUエンコーダーの要件は変更しない。

#40の映像ビットレート指定時は -b:v / -maxrate / -bufsize を用いる。自動時はエンコーダー固有の品質制御を維持する。固定ビットレート指定は厳密な出力容量指定ではない。

## NVIDIA NVENC が利用できない場合

Windows PowerShellで次を確認する。アプリ実行ファイルと同じフォルダにFFmpegを配置した場合は、アプリがそちらを優先する点に注意する。

```powershell
nvidia-smi --query-gpu=name,driver_version --format=csv
ffmpeg -hide_banner -encoders | findstr nvenc
ffmpeg -hide_banner -loglevel error -nostdin -xerror -f lavfi -i color=c=black:s=1920x1080:r=30 -frames:v 3 -an -c:v h264_nvenc -preset p4 -rc vbr -cq 20 -b:v 0 -pix_fmt yuv420p -f null -
```

最終コマンドはアプリの標準品質での試験エンコードと同じ条件。h264_nvencの一覧表示だけでは実機での利用を保証しない。`Driver does not support the required nvenc API version` が出る場合は、FFmpegが要求するAPIを満たすGPUドライバーへ更新して再起動し、GPUを再検出する。最低ドライバーバージョンはFFmpegビルドに依存するため固定値として扱わない。更新できない場合は互換性のあるFFmpeg/FFprobeの組み合わせかCPUを使用する。
