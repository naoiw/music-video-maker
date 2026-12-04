//! Prepare finite, filtered PCM for the final muxer and visualizers.

use super::output::positive_duration;
use crate::{
    audio, encode_job,
    encode_job::{EncodeJob, Phase},
    ffmpeg::Tool,
};
use std::path::{Path, PathBuf};

pub(super) struct PreparedAudio {
    _directory: tempfile::TempDir,
    pub(super) path: PathBuf,
    pub(super) duration: f64,
}

// Finish the whole filter chain before muxing. Some FFmpeg versions handle
// buffered audio and -shortest differently when both encoders run together.
pub(super) fn prepare_audio(
    audio_path: &str,
    graph: &str,
    info: &audio::AudioInfo,
    parent: &Path,
    job: &EncodeJob,
) -> Result<PreparedAudio, String> {
    let directory = tempfile::Builder::new()
        .prefix(".music-video-maker-audio-")
        .tempdir_in(parent)
        .map_err(|error| {
            crate::errors::io_error("音声の一時フォルダを作成できません", &error, "OUTPUT_IO")
        })?;
    let path = directory.path().join("filtered.wav");
    let output = path
        .to_str()
        .ok_or_else(|| "音声の一時パスを処理できません。".to_owned())?;
    let rate = info.sample_rate.to_string();
    let channels = info.channels.to_string();
    encode_job::run_ffmpeg(
        &[
            "-hide_banner",
            "-loglevel",
            "error",
            "-nostdin",
            "-nostats",
            "-progress",
            "pipe:1",
            "-xerror",
            "-y",
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            audio::AUDIO_FORMATS,
            "-i",
            audio_path,
            "-map",
            "0:a:0",
            "-map_metadata",
            "-1",
            "-af",
            graph,
            "-ar",
            &rate,
            "-ac",
            &channels,
            "-c:a",
            "pcm_f32le",
            "-f",
            "wav",
            "-rf64",
            "auto",
            output,
        ],
        job,
        Phase::Filtering,
        (0.0, 0.15),
    )?;
    job.check_cancelled()?;
    let probe = Tool::Ffprobe.run(&[
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-f",
        "wav",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        "-i",
        output,
    ])?;
    let duration = positive_duration(String::from_utf8_lossy(&probe.stdout).trim())
        .map_err(|error| crate::errors::tagged("OUTPUT_VERIFY", error))?;
    if (duration - info.duration_seconds).abs() > 0.2 {
        return Err(crate::errors::tagged(
            "OUTPUT_VERIFY",
            format!(
                "音声加工後の長さが入力と一致しません（入力 {:.3} 秒、加工後 {duration:.3} 秒）。",
                info.duration_seconds
            ),
        ));
    }
    job.check_cancelled()?;
    Ok(PreparedAudio {
        _directory: directory,
        path,
        duration,
    })
}
