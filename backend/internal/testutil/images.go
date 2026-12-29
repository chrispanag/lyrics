package testutil

import (
	"bytes"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"image/png"
	"testing"
)

var Opaque = color.NRGBA{R: 0x33, G: 0x66, B: 0x99, A: 0xff}

func SolidPNG(tb testing.TB, width, height int, fill color.NRGBA) []byte {
	tb.Helper()

	img := image.NewNRGBA(image.Rect(0, 0, width, height))
	draw.Draw(img, img.Bounds(), image.NewUniform(fill), image.Point{}, draw.Src)

	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		tb.Fatalf("encode png: %v", err)
	}
	return out.Bytes()
}

func BandsPNG(tb testing.TB, band int, fills ...color.NRGBA) []byte {
	tb.Helper()

	img := image.NewNRGBA(image.Rect(0, 0, band*len(fills), band))
	for i, fill := range fills {
		strip := image.Rect(i*band, 0, (i+1)*band, band)
		draw.Draw(img, strip, image.NewUniform(fill), image.Point{}, draw.Src)
	}

	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		tb.Fatalf("encode png: %v", err)
	}
	return out.Bytes()
}

func SolidJPEG(tb testing.TB, width, height int) []byte {
	tb.Helper()

	img := image.NewYCbCr(image.Rect(0, 0, width, height), image.YCbCrSubsampleRatio420)
	for i := range img.Y {
		img.Y[i] = 0x80
	}
	for i := range img.Cb {
		img.Cb[i] = 0x80
		img.Cr[i] = 0x80
	}

	var out bytes.Buffer
	if err := jpeg.Encode(&out, img, nil); err != nil {
		tb.Fatalf("encode jpeg: %v", err)
	}
	return out.Bytes()
}

func PNGHeader(width, height uint32) []byte {
	var data [13]byte
	binary.BigEndian.PutUint32(data[0:], width)
	binary.BigEndian.PutUint32(data[4:], height)
	copy(data[8:], []byte{8, 6, 0, 0, 0})
	ihdr := append([]byte("IHDR"), data[:]...)

	out := []byte("\x89PNG\r\n\x1a\n")
	out = binary.BigEndian.AppendUint32(out, uint32(len(data)))
	out = append(out, ihdr...)
	return binary.BigEndian.AppendUint32(out, crc32.ChecksumIEEE(ihdr))
}
