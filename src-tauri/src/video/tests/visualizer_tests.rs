use super::*;

#[test]
fn visualizer_validates_color_and_keeps_file_inputs_finite() {
    let mut layer = overlay("", 80);
    layer.visualizer = Some(visualizer::Visualizer {
        style: visualizer::Style::Frequency,
        color: "#ffffff".into(),
        transparent: true,
    });
    assert!(layer.validate().is_ok());
    layer.visualizer.as_mut().unwrap().color = "#fff;evil".into();
    assert!(layer.validate().is_err());
    layer.visualizer.as_mut().unwrap().color = "#abcdef".into();
    layer.path = "forbidden.mkv".into();
    assert!(layer.validate().is_err());
    // Private prepared file paths are inserted only after validation.
    layer.path = "generated.mkv".into();
    let args = encoder_args(
        "filtered.wav",
        "base.png",
        VisualKind::Png,
        "out.mp4",
        cpu_settings(),
        AudioTiming::Prepared("2.000000"),
        &[(&layer, VisualKind::Visualizer)],
    );
    assert!(args.windows(2).any(|pair| pair == ["-f", "matroska"]));
    assert!(args.windows(2).any(|pair| pair == ["-map", "1:a:0"]));
    assert!(args.windows(2).any(|pair| pair == ["-t", "2.000000"]));
    assert!(!args.iter().any(|arg| arg == "-stream_loop"));
    let graph = args.iter().find(|arg| arg.contains("[layer0]")).unwrap();
    assert!(graph.contains("colorkey=0x000000"));
    assert!(graph.contains("shortest=0:eof_action=pass:repeatlast=0"));
}

#[test]
#[ignore = "requires FFmpeg and FFprobe"]
fn encodes_all_visualizer_styles_and_preserves_audio_duration() {
    let dir = tempfile::tempdir().unwrap();
    let audio = dir.path().join("tone.wav");
    let base = dir.path().join("base.png");
    Tool::Ffmpeg
        .run(&[
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:sample_rate=48000:duration=1.8",
            "-af",
            "volume=4",
            "-c:a",
            "pcm_s16le",
            audio.to_str().unwrap(),
        ])
        .unwrap();
    image::RgbImage::from_pixel(160, 90, image::Rgb([0, 0, 180]))
        .save(&base)
        .unwrap();
    let filters: Vec<audio_filters::FilterEntry> =
        serde_json::from_str(r#"[{"enabled":true,"filter":{"kind":"gain","gainDb":-6}}]"#).unwrap();
    for (index, style) in [
        visualizer::Style::Waveform,
        visualizer::Style::Frequency,
        visualizer::Style::Volume,
        visualizer::Style::Spectrogram,
    ]
    .into_iter()
    .enumerate()
    {
        let mut layer = overlay("", 100);
        layer.visualizer = Some(visualizer::Visualizer {
            style,
            color: "#ffffff".into(),
            transparent: true,
        });
        let output = dir.path().join(format!("visualizer-{index}.mp4"));
        let info = encode_video(
            audio.to_str().unwrap(),
            base.to_str().unwrap(),
            output.to_str().unwrap(),
            OutputSettings {
                fit: ImageFit::Contain,
                ..cpu_settings()
            },
            &filters,
            &[layer],
            &EncodeJob::default(),
        )
        .unwrap();
        assert!((info.duration_seconds - 1.8).abs() < 0.2);
        let pixels = sample_color_at(
            &output,
            "0.8",
            "crop=960:540:480:270,scale=160:90,format=rgb24",
        );
        assert!(
            pixels
                .as_chunks::<3>()
                .0
                .iter()
                .any(|pixel| pixel[0] > 60 || pixel[1] > 60),
            "missing visualizer {style:?}"
        );
        let corner = sample_color_at(&output, "0.8", "crop=2:2:20:20,format=rgb24");
        assert!(corner[2] > 120 && corner[0] < 30);
    }
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 6);
}

#[test]
#[ignore = "requires FFmpeg and FFprobe"]
fn visualizers_follow_tone_onset_and_output_audio_gain() {
    let dir = tempfile::tempdir().unwrap();
    let audio = dir.path().join("tone.wav");
    let base = dir.path().join("base.png");
    let output = dir.path().join("sync.mp4");
    Tool::Ffmpeg
        .run(&[
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            "aevalsrc=if(between(t\\,0.5\\,1.4)\\,0.8*sin(2*PI*440*t)\\,0):s=48000:d=2",
            "-c:a",
            "pcm_s16le",
            audio.to_str().unwrap(),
        ])
        .unwrap();
    image::RgbImage::from_pixel(160, 90, image::Rgb([0, 0, 180]))
        .save(&base)
        .unwrap();
    let filters: Vec<audio_filters::FilterEntry> =
        serde_json::from_str(r#"[{"enabled":true,"filter":{"kind":"gain","gainDb":-6}}]"#).unwrap();
    let mut layer = overlay("", 100);
    layer.x = 1000;
    layer.y = 2000;
    layer.width = 8000;
    layer.height = 2000;
    layer.visualizer = Some(visualizer::Visualizer {
        style: visualizer::Style::Volume,
        color: "#ffffff".into(),
        transparent: true,
    });
    let mut second = layer.clone();
    second.y = 6000;
    let info = encode_video(
        audio.to_str().unwrap(),
        base.to_str().unwrap(),
        output.to_str().unwrap(),
        OutputSettings {
            fit: ImageFit::Contain,
            ..cpu_settings()
        },
        &filters,
        &[layer.clone(), second],
        &EncodeJob::default(),
    )
    .unwrap();
    assert!((info.duration_seconds - 2.0).abs() < 0.2);
    // Both meters use the processed 0.4-amplitude tone, not the raw 0.8.
    let before = sample_color_at(&output, "0.2", "crop=2:2:500:324,format=rgb24");
    let active = sample_color_at(&output, "1.0", "crop=2:2:500:324,format=rgb24");
    let first = sample_color_at(&output, "1.0", "crop=2:2:1112:324,format=rgb24");
    let second = sample_color_at(&output, "1.0", "crop=2:2:1112:756,format=rgb24");
    assert_eq!(active.len(), 12);
    assert!(before[2] > 120 && before[0] < 40, "{before:?}");
    assert!(active[0] > 150 && active[1] > 150, "{active:?}");
    assert!(first[2] > 120 && first[0] < 40, "{first:?}");
    assert!(second[2] > 120 && second[0] < 40, "{second:?}");

    // No enabled filters: the anull PCM follows the original 0.8-amplitude tone.
    let bypass = dir.path().join("bypass.mp4");
    encode_video(
        audio.to_str().unwrap(),
        base.to_str().unwrap(),
        bypass.to_str().unwrap(),
        OutputSettings {
            fit: ImageFit::Contain,
            ..cpu_settings()
        },
        &[],
        &[layer],
        &EncodeJob::default(),
    )
    .unwrap();
    let raw = sample_color_at(&bypass, "1.0", "crop=2:2:1112:324,format=rgb24");
    assert!(raw[0] > 150 && raw[1] > 150, "{raw:?}");
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 4);
}

#[test]
#[ignore = "requires FFmpeg"]
fn frequency_visualizer_draws_32_separated_bars() {
    let pixels = frequency_frame("anoisesrc=r=48000:d=1:seed=42");
    for bar in 0..32 {
        let center = (179 * 640 + bar * 20 + 8) * 3;
        assert!(pixels[center] > 200, "bar {bar} is not visible");
        for row in 0..180 {
            for gap in 16..20 {
                let offset = (row * 640 + bar * 20 + gap) * 3;
                assert_eq!(&pixels[offset..offset + 3], &[0, 0, 0]);
            }
        }
    }
}

fn frequency_frame(source: &str) -> Vec<u8> {
    let config = visualizer::Visualizer {
        style: visualizer::Style::Frequency,
        color: "#ffffff".into(),
        transparent: true,
    };
    let graph = format!("[0:a]{}[v]", config.filter(30, "1.000000"));
    let pixels = Tool::Ffmpeg
        .run(&[
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            source,
            "-filter_complex_threads",
            "1",
            "-filter_complex",
            &graph,
            "-map",
            "[v]",
            "-frames:v",
            "1",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "-",
        ])
        .unwrap()
        .stdout;
    assert_eq!(pixels.len(), 640 * 180 * 3);
    pixels
}

fn frequency_heights(source: &str) -> [usize; 32] {
    let pixels = frequency_frame(source);
    std::array::from_fn(|bar| {
        (0..180)
            .filter(|row| pixels[(row * 640 + bar * 20 + 8) * 3] > 200)
            .count()
    })
}

#[test]
#[ignore = "requires FFmpeg"]
fn frequency_amplitude_preserves_contrast_between_levels_and_bands() {
    for rate in [8000, 44100, 48000] {
        let loud = frequency_heights(&format!(
            "aevalsrc=0.8*sin(2*PI*440*t):s={rate}:d=1"
        ));
        let quiet = frequency_heights(&format!(
            "aevalsrc=0.08*sin(2*PI*440*t):s={rate}:d=1"
        ));
        let loud_peak = *loud.iter().max().unwrap();
        let quiet_peak = *quiet.iter().max().unwrap();
        assert!((145..=180).contains(&loud_peak), "rate={rate}: {loud:?}");
        assert!((10..=30).contains(&quiet_peak), "rate={rate}: {quiet:?}");
        assert!(loud_peak > quiet_peak * 5);

        let mixed = frequency_heights(&format!(
            "aevalsrc=0.65*sin(2*PI*120*t)+0.10*sin(2*PI*440*t)+0.035*sin(2*PI*2100*t):s={rate}:d=1"
        ));
        assert!(
            *mixed.iter().max().unwrap() > 120,
            "rate={rate}: {mixed:?}"
        );
        assert!(
            mixed.iter().filter(|&&height| height < 36).count() >= 24,
            "rate={rate}: {mixed:?}"
        );
        let noise = frequency_heights(&format!("anoisesrc=r={rate}:d=1:seed=42:a=0.8"));
        assert!(
            noise.iter().all(|&height| height < 36),
            "rate={rate}: {noise:?}"
        );
        let silence = frequency_heights(&format!("anullsrc=r={rate}:cl=mono:d=1"));
        assert!(silence.iter().all(|&height| height <= 2));
    }
}
