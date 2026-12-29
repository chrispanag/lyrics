package imaging

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/jpeg"

	"golang.org/x/image/draw"

	_ "image/png"
)

const (
	MaxBytes = 1 << 20

	MaxDimension = 1024

	StoredEdge = 256

	contentTypeJPEG = "image/jpeg"

	jpegQuality = 82
)

var (
	ErrTooLarge    = errors.New("image is too large")
	ErrUnsupported = errors.New("unsupported image")
)

func Normalize(data []byte) ([]byte, string, error) {
	if len(data) == 0 {
		return nil, "", fmt.Errorf("%w: no image data", ErrUnsupported)
	}
	if len(data) > MaxBytes {
		return nil, "", fmt.Errorf("%w: %d encoded bytes", ErrTooLarge, len(data))
	}

	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, "", fmt.Errorf("%w: %w", ErrUnsupported, err)
	}
	if cfg.Width < 1 || cfg.Height < 1 {
		return nil, "", fmt.Errorf("%w: %s image has no pixels", ErrUnsupported, format)
	}
	if cfg.Width > MaxDimension || cfg.Height > MaxDimension {
		return nil, "", fmt.Errorf("%w: %dx%d pixels", ErrTooLarge, cfg.Width, cfg.Height)
	}

	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, "", fmt.Errorf("%w: %w", ErrUnsupported, err)
	}

	var out bytes.Buffer
	if err := jpeg.Encode(&out, square(src), &jpeg.Options{Quality: jpegQuality}); err != nil {
		return nil, "", fmt.Errorf("encode jpeg: %w", err)
	}
	return out.Bytes(), contentTypeJPEG, nil
}

func square(src image.Image) image.Image {
	crop := centered(src.Bounds())
	edge := min(crop.Dx(), StoredEdge)
	dst := image.NewRGBA(image.Rect(0, 0, edge, edge))

	op := draw.Src
	if opaque, ok := src.(interface{ Opaque() bool }); !ok || !opaque.Opaque() {
		draw.Draw(dst, dst.Bounds(), image.White, image.Point{}, draw.Src)
		op = draw.Over
	}

	fit(dst, src, crop, op)
	return dst
}

func fit(dst *image.RGBA, src image.Image, crop image.Rectangle, op draw.Op) {
	if dst.Bounds().Dx() == crop.Dx() {
		draw.Draw(dst, dst.Bounds(), src, crop.Min, op)
		return
	}
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, crop, op, nil)
}

func centered(bounds image.Rectangle) image.Rectangle {
	size := min(bounds.Dx(), bounds.Dy())
	x := bounds.Min.X + (bounds.Dx()-size)/2
	y := bounds.Min.Y + (bounds.Dy()-size)/2
	return image.Rect(x, y, x+size, y+size)
}
