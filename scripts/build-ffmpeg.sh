#!/usr/bin/env bash
set -euo pipefail

target=${1:?Specify linux-x64, win32-x64, darwin-arm64 or darwin-x64}
here=$(cd "$(dirname "$0")" && pwd)
output="$PWD/release/ffmpeg/$target"
suffix=
case "$target" in
  linux-x64)
    lame=(CFLAGS=-fPIC)
    ffmpeg=(--arch=x86_64)
    ;;
  win32-x64)
    suffix=.exe
    lame=(--host=x86_64-w64-mingw32)
    ffmpeg=(--enable-cross-compile --target-os=mingw32 --arch=x86_64
      --cross-prefix=x86_64-w64-mingw32- --extra-ldflags=-static)
    ;;
  darwin-arm64|darwin-x64)
    arch=arm64
    host=aarch64
    if [[ $target == darwin-x64 ]]; then
      arch=x86_64
      host=x86_64
    fi
    triple="$arch-apple-macos11"
    lame=(--host="$host-apple-darwin" "CC=/usr/bin/clang -target $triple" "CFLAGS=-fPIC -target $triple")
    ffmpeg=(--enable-cross-compile --target-os=darwin --arch="$arch" --cc=/usr/bin/clang
      "--extra-cflags=-target $triple" "--extra-ldflags=-target $triple")
    ;;
  *) echo "Unsupported target: $target" >&2; exit 1 ;;
esac

if cmp -s "$0" "$output/source/build-ffmpeg.sh" &&
   (cd "$output" && shasum -a 256 -c SHA256SUMS); then
  exit 0
fi

# The upstream makefiles cannot handle spaces in build paths.
work=$(mktemp -d /tmp/auto-digger-ffmpeg.XXXXXXXX)
trap 'rm -rf "$work"' EXIT
jobs=$(getconf _NPROCESSORS_ONLN || sysctl -n hw.ncpu)
if ((jobs > 8)); then jobs=8; fi
mkdir -p "$work/bundle/source"
cd "$work/bundle/source"
cp "$here/build-ffmpeg.sh" .

unpack() {
  local archive=${1##*/}
  if [[ -f "$here/$archive" ]]; then
    cp "$here/$archive" .
  else
    curl --fail --location --retry 3 --output "$archive" "$1"
  fi
  echo "$2  $archive" | shasum -a 256 -c -
  tar -xzf "$archive" -C "$work"
}

unpack https://ffmpeg.org/releases/ffmpeg-8.1.2.tar.gz \
  32faba5ef67340d54724941eae1425580791195312a4fd13bf6f820a2818bf22
unpack https://downloads.sourceforge.net/project/lame/lame/3.100/lame-3.100.tar.gz \
  ddfe36cab873794038ae2c1210557ad34857a4b6bdc515785d1da9e175b1da1e
cp "$work/ffmpeg-8.1.2/COPYING.LGPLv2.1" ffmpeg.LICENSE
cp "$work/lame-3.100/LICENSE" lame.LICENSE
cp "$work/lame-3.100/COPYING" lame.COPYING
cat > README.md <<EOF
# Rebuild FFmpeg and FFprobe for $target

These tools use FFmpeg 8.1.2 (https://ffmpeg.org) and the LAME 3.100
MP3 encoder (https://lame.sourceforge.io) under the GNU LGPL. See the
adjacent licences. Both source archives are unmodified.

Copy this directory to a writable location. Use Bash, GNU make, Perl,
tar, shasum and NASM. Use GCC on Linux x64 for linux-x64. For win32-x64
also install gcc-mingw-w64-x86-64 on Linux. For either Darwin target use
macOS with Xcode Command Line Tools.

Run \`bash build-ffmpeg.sh $target\` here. It uses the included archives
offline and writes both tools to \`release/ffmpeg/$target\`. To relink
with modified sources, edit the script after unpacking or update the
archive and its SHA-256 in the script. Replace the executables beside
the source directory. Modifying a signed application invalidates its signature.
EOF

cd "$work/lame-3.100"
./configure --prefix="$work/deps" --enable-static --disable-shared \
  --disable-frontend --disable-gtktest "${lame[@]}"
make -j"$jobs"
make install

cd "$work/ffmpeg-8.1.2"
# yt-dlp passes -movflags even for MP3 output.
./configure "${ffmpeg[@]}" --extra-cflags=-I../deps/include --extra-ldflags=-L../deps/lib \
  --disable-autodetect --disable-xlib --disable-doc --disable-debug --disable-network \
  --disable-avdevice --disable-swscale --disable-ffplay --disable-everything \
  --enable-libmp3lame --enable-encoder=libmp3lame --enable-muxer=mp3,mp4,ipod \
  --enable-protocol=file,pipe --enable-filter=aresample \
  --enable-demuxer=matroska,mov,wav,mp3,aac,ogg \
  --enable-parser=aac,mpegaudio,opus,vorbis \
  --enable-decoder=aac,opus,vorbis,mp3float,pcm_s16le,pcm_s24le,pcm_s32le,pcm_f32le,pcm_u8
make -j"$jobs"
cp "ffmpeg$suffix" "ffprobe$suffix" "$work/bundle/"
cd "$work/bundle"
shasum -a 256 "ffmpeg$suffix" "ffprobe$suffix" source/* > SHA256SUMS
mkdir -p "$output"
cp -R . "$output/"
