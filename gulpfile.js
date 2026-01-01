import gulp from 'gulp';
import browserSync from 'browser-sync';
import { deleteAsync } from 'del';
import cleanCSS from 'gulp-clean-css';
import autoprefixer from 'gulp-autoprefixer';
import sourcemaps from 'gulp-sourcemaps';
import ifPlugin from 'gulp-if';
import rename from 'gulp-rename';
import webpack from 'webpack-stream';
import path from 'path';
import gulpSass from 'gulp-sass';
import dartSass from 'sass';
import newer from 'gulp-newer';
import fs from 'fs';
import fileInclude from 'gulp-file-include';

import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);


// Используем Dart Sass
const sass = gulpSass(dartSass);

const browserSyncInstance = browserSync.create();

const NODE_ENV = process.env.NODE_ENV || 'production';
const npmCommand = process.env.npm_lifecycle_event;
const isDevMode = NODE_ENV === 'development';
const isStartMode = npmCommand === 'start';

console.log(`🚀 Режим: ${isDevMode ? 'Разработки' : 'Продакшена'}`);
if (isStartMode) console.log('📁 Запуск статического сервера');

const PORT = process.env.PORT || 3000;

const paths = {
	src: {
		html: 'src/pages/*.html',
		components: 'src/components/**/*.html',
		styles: 'src/styles/*.{css,scss,sass}',
		scripts: 'src/scripts/*.js',
		static: 'static/**/*'
	},
	watch: {
		html: ['src/pages/**/*.html', 'src/components/**/*.html'],
		components: 'src/components/**/*.html',
		styles: 'src/styles/**/*.{css,scss,sass}',
		scripts: 'src/scripts/**/*.js',
		static: 'static/**/*'
	},
	dest: {
		base: 'dist/',
		css: 'dist/css/',
		js: 'dist/js/',
		static: 'dist/static/'
	}
};



const clean = async () => {
	return await deleteAsync(['dist/**/*', '!dist']);
};


export const processStatic = () => {
	return gulp.src(paths.src.static)
		.pipe(ifPlugin(isDevMode && !isStartMode, newer(paths.dest.static)))
		.pipe(gulp.dest(paths.dest.static))
		.pipe(ifPlugin(isDevMode && !isStartMode, browserSyncInstance.stream()));
};

export const processHTML = () => {
	return gulp.src(paths.src.html)
		.pipe(fileInclude({
			prefix: '@',
			basepath: 'src/components',
			context: {
				env: NODE_ENV,
				isDev: isDevMode,
				timestamp: new Date().getTime()
			}
		}))
		.pipe(gulp.dest(paths.dest.base))
		.pipe(ifPlugin(isDevMode && !isStartMode, browserSyncInstance.stream()))
		.pipe(gulp.dest(paths.dest.base))
};

export const processCSS = () => {
	return gulp.src(paths.src.styles)
		.pipe(ifPlugin(isDevMode && !isStartMode, newer(paths.dest.css)))
		.pipe(ifPlugin(isDevMode && !isStartMode, sourcemaps.init()))
		.pipe(sass({
			outputStyle: isDevMode ? 'expanded' : 'compressed',
			includePaths: ['node_modules', 'src/styles']
		}).on('error', sass.logError))
		.pipe(autoprefixer({
			overrideBrowserslist: ['last 2 versions'],
			cascade: false
		}))
		.pipe(ifPlugin(!isDevMode, cleanCSS({ level: 2 })))
		.pipe(rename({ suffix: '.min' }))
		.pipe(ifPlugin(isDevMode && !isStartMode, sourcemaps.write('.')))
		.pipe(gulp.dest(paths.dest.css))
		.pipe(ifPlugin(isDevMode && !isStartMode, browserSyncInstance.stream()));
};

// Функция для автоматического получения всех JS файлов как entry points
function getJSEntries() {
	const scriptsDir = 'src/scripts';

	const entries = {};

	if (fs.existsSync(scriptsDir)) {
		const files = fs.readdirSync(scriptsDir)
			.filter(file => file.endsWith('.js'))
			.map(file => ({
				name: path.basename(file, '.js'),
				path: `./${path.join(scriptsDir, file)}`
			}));

		// Создаем entry для каждого файла
		files.forEach(file => {
			entries[file.name] = file.path;
		});

		console.log(`📦 JS файлы для сборки: ${files.map(f => f.name).join(', ')}`);
	}

	return entries;
}

export const processJS = () => {
	// Получаем автоматически все entry points
	const entries = getJSEntries();

	return gulp.src(paths.src.scripts)
		.pipe(ifPlugin(isDevMode && !isStartMode, sourcemaps.init()))
		.pipe(webpack({
			mode: isDevMode ? 'development' : 'production',
			entry: entries,
			output: {
				filename: '[name].min.js'
			},
			module: {
				rules: [
					{
						test: /\.js$/,
						exclude: /node_modules/,
						use: {
							loader: 'babel-loader',
							options: {
								presets: ['@babel/preset-env'],
								plugins: ['@babel/plugin-transform-runtime']
							}
						}
					}
				]
			},
			devtool: isDevMode ? 'source-map' : false,
			resolve: {
				modules: ['node_modules', 'src/scripts']
			},
			// Кеширование для ускорения dev сборки
			cache: isDevMode ? {
				type: 'filesystem',
				buildDependencies: {
					config: [__filename]
				}
			} : false
		}))
		.pipe(ifPlugin(isDevMode && !isStartMode, sourcemaps.write('.')))
		.pipe(gulp.dest(paths.dest.js))
		.pipe(ifPlugin(isDevMode && !isStartMode, browserSyncInstance.stream()));
};

export const serveStatic = () => {
	return browserSyncInstance.init({
		server: {
			baseDir: paths.dest.base,
			directory: false,
			serveStaticOptions: {
				extensions: ['html']
			}
		},
		ui: false,
		port: PORT,
		notify: false,
		open: false,
		injectChanges: isDevMode && !isStartMode,
		watch: isDevMode && !isStartMode,
	});
};

export const watch = () => {
	if (isStartMode) {
		console.log('⚠️  Watch отключен в режиме start');
		return Promise.resolve();
	}

	gulp.watch([paths.watch.html, paths.watch.components], processHTML);
	gulp.watch(paths.watch.styles, processCSS);
	gulp.watch(paths.watch.scripts, processJS);
	gulp.watch(paths.watch.static, processStatic);

	// Удаление файлов при переименовании или удалении исходников
	gulp.watch(paths.watch.styles).on('unlink', (filepath) => {
		const fileName = path.basename(filepath, path.extname(filepath));
		const destFile = path.join(paths.dest.css, `${fileName}.min.css`);
		deleteAsync(destFile).then(() => {
			console.log('🗑️  Удален CSS:', path.basename(destFile));
		});
	});

	gulp.watch(paths.watch.scripts).on('unlink', (filepath) => {
		const fileName = path.basename(filepath, '.js');
		const destFile = path.join(paths.dest.js, `${fileName}.min.js`);
		deleteAsync(destFile).then(() => {
			console.log('🗑️  Удален JS:', path.basename(destFile));
		});
	});

	gulp.watch(paths.watch.html).on('unlink', (filepath) => {
		const fileName = path.basename(filepath);
		const destFile = path.join(paths.dest.base, fileName);
		deleteAsync(destFile).then(() => {
			console.log('🗑️  Удален HTML:', fileName);
		});
	});

	gulp.watch(paths.watch.static).on('unlink', (filepath) => {
		const srcBase = paths.src.static.replace('/**/*', '');
		const destBase = paths.dest.static;

		const destPath = filepath.replace(srcBase, destBase);

		deleteAsync(destPath).then(() => {
			console.log('🗑️  Удален статический файл:', path.basename(destPath));
		});
	});

	return Promise.resolve();
};

const build = gulp.series(
	clean,
	gulp.parallel(processHTML, processCSS, processJS, processStatic)
);

const dev = gulp.series(
	clean,
	gulp.parallel(processHTML, processCSS, processJS, processStatic),
	gulp.parallel(serveStatic, watch)
);

const start = gulp.series(
	clean,
	gulp.parallel(processHTML, processCSS, processJS, processStatic),
	serveStatic
);

export { build, clean, start, dev };

const currentMode = isStartMode ? 'start' : (isDevMode ? 'dev' : 'build');

const modes = {
	start,
	dev,
	build
};

export default modes[currentMode];