<?php

namespace AnyE2E\Laravel\Console;

use Closure;
use Illuminate\Console\Command;
use Illuminate\Routing\Route;
use ReflectionClass;
use ReflectionFunction;
use Throwable;

class RoutesCommand extends Command
{
    protected $signature = 'anye2e:routes';

    protected $description = 'Print the route table AnyE2E uses to build its impact map';

    /** Prints every application route with its name, URI, methods and the file that handles it, as JSON. */
    public function handle()
    {
        $routes = collect($this->laravel['router']->getRoutes()->getRoutes())
            ->reject(fn (Route $route) => str_starts_with($route->uri(), '_anye2e'))
            ->map(fn (Route $route) => [
                'name' => $route->getName(),
                'uri' => '/'.ltrim($route->uri(), '/'),
                'methods' => array_values(array_diff($route->methods(), ['HEAD'])),
                'file' => $this->fileOf($route),
            ])
            ->sortBy(fn ($r) => $r['uri']."\0".$r['name'])
            ->values()
            ->all();

        $this->line(json_encode($routes, JSON_UNESCAPED_SLASHES));

        return 0;
    }

    /** Resolves the repository-relative path of the file that handles a route. */
    private function fileOf(Route $route): ?string
    {
        try {
            $action = $route->getAction('uses');
            if ($action instanceof Closure) {
                return $this->relative((new ReflectionFunction($action))->getFileName());
            }
            if (is_string($action)) {
                return $this->relative((new ReflectionClass(explode('@', $action)[0]))->getFileName());
            }
        } catch (Throwable $e) {
            return null;
        }

        return null;
    }

    /** Converts an absolute path to a POSIX path relative to the repository root. */
    private function relative(string $path): string
    {
        $configured = $this->laravel['config']->get('anye2e.root') ?: base_path();
        $root = rtrim(str_replace('\\', '/', realpath($configured) ?: $configured), '/').'/';
        $path = str_replace('\\', '/', realpath($path) ?: $path);

        return str_starts_with($path, $root) ? substr($path, strlen($root)) : $path;
    }
}
