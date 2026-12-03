package com.project.service;

import com.project.common.BizException;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.util.Locale;

record ImageUpload(BufferedImage image, String format) {
    private static final long MAX_BYTES = 5 * 1024 * 1024;
    private static final long MAX_PIXELS = 16_000_000;

    static ImageUpload read(MultipartFile file) throws IOException {
        if (file.isEmpty() || file.getSize() > MAX_BYTES) {
            throw BizException.of400("请选择不超过 5 MB 的 JPEG 或 PNG 图片");
        }
        try (var stream = file.getInputStream(); var input = new MemoryCacheImageInputStream(stream)) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw BizException.of400("图片内容无效，仅支持 JPEG 和 PNG");
            }

            var reader = readers.next();
            try {
                reader.setInput(input, true, true);
                String format = reader.getFormatName().toLowerCase(Locale.ROOT);
                if (!format.equals("jpeg") && !format.equals("png")) {
                    throw BizException.of400("仅支持 JPEG 和 PNG 图片");
                }
                long pixels = (long) reader.getWidth(0) * reader.getHeight(0);
                if (pixels <= 0 || pixels > MAX_PIXELS) {
                    throw BizException.of400("图片最多支持 1600 万像素");
                }
                return new ImageUpload(reader.read(0), format);
            } finally {
                reader.dispose();
            }
        }
    }

    String extension() {
        return format.equals("jpeg") ? "jpg" : "png";
    }
}
