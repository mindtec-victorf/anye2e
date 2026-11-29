<?php

namespace AnyE2E\Laravel\Http;

use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use ReflectionMethod;

class TestDataController
{
    /** Creates records of a model, through its factory when it has one, and returns the first one. */
    public function factory(Request $request)
    {
        $class = $this->modelClass((string) $request->input('model'));
        if (! $class) {
            return response()->json(['error' => 'unknown model '.$request->input('model')], 422);
        }
        $record = $this->create($class, (array) $request->input('attributes', []));

        return response()->json(['model' => $request->input('model'), 'id' => $record->getKey(), 'attributes' => $record->fresh()->toArray()], 201);
    }

    /** Logs a user in, by id or by creating one from attributes, and returns its id with the session cookie. */
    public function login(Request $request)
    {
        $class = config('anye2e.user_model');
        $user = is_numeric($request->input('user')) ? $class::find($request->input('user')) : null;
        if (! $user) {
            $user = $this->create($class, (array) $request->input('attributes', []));
        }
        Auth::guard(config('anye2e.login_guard'))->login($user);
        $request->session()->regenerate();

        return response()->json(['id' => $user->getKey()]);
    }

    /** Resolves a short or fully qualified model name to an Eloquent model class. */
    private function modelClass(string $name): ?string
    {
        foreach ([$name, config('anye2e.models_namespace').$name] as $candidate) {
            if ($name !== '' && class_exists($candidate) && is_subclass_of($candidate, Model::class)) {
                return $candidate;
            }
        }

        return null;
    }

    /** Returns the factory of a model, or null when the model has none. */
    private function factoryFor(string $class): ?Factory
    {
        if (! method_exists($class, 'factory')) {
            return null;
        }
        $method = new ReflectionMethod($class, 'newFactory');
        $method->setAccessible(true);
        $factory = $method->invoke(null);
        if ($factory instanceof Factory) {
            return $factory;
        }
        $name = Factory::resolveFactoryName($class);

        return class_exists($name) ? $name::new() : null;
    }

    /** Creates one record of a model with the given attributes, using its factory when available. */
    private function create(string $class, array $attributes): Model
    {
        if ($factory = $this->factoryFor($class)) {
            return $factory->create($attributes);
        }
        $record = new $class();
        $record->forceFill($attributes)->save();

        return $record;
    }
}
