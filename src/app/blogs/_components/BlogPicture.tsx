// 元のPNGはSNSやWebP非対応のブラウザにも配信する。表示用の画像はビルド時に生成する。
const sources = import.meta.glob<string>('/public/assets/blog-images/**/*.png', {
  eager: true,
  import: 'default',
  query: '?w=320;640;1200&format=webp&as=srcset',
});

type Props = {
  src: string;
  alt: string;
  width: number;
  height: number;
  sizes?: string;
  className?: string;
};

export const BlogPicture = ({ src, alt, width, height, sizes = `${width}px`, className }: Props) => (
  <picture className="contents">
    <source type="image/webp" srcSet={sources[`/public${src}`]} sizes={`auto, ${sizes}`} />
    <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" className={className} />
  </picture>
);

export const blogCoverPath = (category: string, slug: string) => `/assets/blog-images/og/${category}/${slug}.png`;

type CoverProps = { category: string; slug: string; alt: string; sizes?: string };

export const BlogCover = ({ category, slug, alt, sizes = '(max-width: 672px) 100vw, 672px' }: CoverProps) => (
  <BlogPicture
    src={blogCoverPath(category, slug)}
    alt={alt}
    width={1200}
    height={630}
    className="absolute inset-0 size-full object-contain"
    sizes={sizes}
  />
);
