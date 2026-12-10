import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventsModule } from '../../../events/events.module';
import { SettingsModule } from '../../settings/settings.module';
import { SimulationModule } from '../../simulation/simulation.module';
import { TwinSuggestion } from './twin-suggestion.entity';
import { TwinSuggestionsController } from './twin-suggestions.controller';
import { TwinSuggestionsService } from './twin-suggestions.service';

// Sugerencias del gemelo (persona en el bucle). Módulo aparte del gemelo: usa
// lo que exportan la simulación (los días simulados) y los ajustes, y la
// simulación ya importa el módulo del gemelo (así no hay ciclo)
@Module({
  imports: [
    TypeOrmModule.forFeature([TwinSuggestion]),
    EventsModule,
    SettingsModule,
    SimulationModule,
  ],
  controllers: [TwinSuggestionsController],
  providers: [TwinSuggestionsService],
})
export class TwinSuggestionsModule {}
